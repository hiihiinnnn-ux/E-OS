#include "memory.h"

enum tag {
    END = 0, MODULE = 3, MEMORY_MAP = 6, FRAMEBUFFER = 8,
    ACPI_OLD = 14, ACPI_NEW = 15, EFI_SERVICES_LIVE = 18
};

/* Decode the wire format without unaligned struct loads or aliasing assumptions. */
static uint32_t u32(const uint8_t *p)
{
    return (uint32_t)p[0] | (uint32_t)p[1] << 8 |
           (uint32_t)p[2] << 16 | (uint32_t)p[3] << 24;
}

static uint64_t u64(const uint8_t *p)
{
    return u32(p) | (uint64_t)u32(p + 4) << 32;
}

static bool checksum_ok(const uint8_t *p, size_t length)
{
    uint8_t sum = 0;
    for (size_t i = 0; i < length; i++)
        sum = (uint8_t)(sum + p[i]);
    return sum == 0;
}

/* Only inspect the RSDP copy inside the checked tag. Firmware-provided
   physical pointers need an independent mapping policy before use. */
static void read_rsdp(struct boot_map *map, const uint8_t *p, size_t size, bool modern)
{
    static const uint8_t signature[] = "RSD PTR ";
    if (size < 20 || map->xsdt)
        return;
    for (size_t i = 0; i < 8; i++)
        if (p[i] != signature[i])
            return;
    if (!checksum_ok(p, 20))
        return;
    if (modern) {
        if (size < 36 || p[15] < 2)
            return;
        const uint32_t length = u32(p + 20);
        if (length < 36 || length > size || !checksum_ok(p, length))
            return;
        if (u64(p + 24)) {
            map->acpi_root = u64(p + 24);
            map->xsdt = true;
            return;
        }
    } else if (p[15] != 0) {
        return;
    }
    if (!map->acpi_root)
        map->acpi_root = u32(p + 16);
}

static bool add(struct boot_map *map, uint64_t begin, uint64_t length, bool usable)
{
    if (map->count == MAX_REGIONS || length > UINT64_MAX - begin)
        return false;
    if (length != 0)
        map->regions[map->count++] = (struct region){begin, begin + length, usable};
    return true;
}

static bool read_map(struct boot_map *map, const uint8_t *tag, size_t size)
{
    if (size < 16)
        return false;
    const size_t stride = u32(tag + 8);
    if (stride < 24 || stride % 8 || size == 16 || (size - 16) % stride ||
        (size - 16) / stride > MAX_REGIONS)
        return false;

    /* Later entry versions retain the first 24 bytes. Only type 1 is RAM. */
    for (size_t pos = 16; pos < size; pos += stride) {
        const uint8_t *entry = tag + pos;
        if (!add(map, u64(entry), u64(entry + 8), u32(entry + 16) == 1))
            return false;
    }
    return true;
}

static bool parse(struct boot_map *map, const uint8_t *bytes, size_t available,
                  uint64_t physical, uint64_t kernel_begin, uint64_t kernel_end)
{
    if (!bytes || available < 16 || physical < PAGE_SIZE || physical % 8 ||
        physical >= DIRECT_LIMIT || kernel_begin >= kernel_end || kernel_end > DIRECT_LIMIT)
        return false;
    const size_t total = u32(bytes);
    if (total < 16 || total % 8 || total > available || total > BOOT_INFO_LIMIT ||
        total > DIRECT_LIMIT - physical || (physical < kernel_end && physical + total > kernel_begin))
        return false;

    if (!add(map, 0, 0x100000, false) ||
        !add(map, kernel_begin, kernel_end - kernel_begin, false) ||
        !add(map, physical, total, false))
        return false;

    bool found_map = false;
    for (size_t pos = 8; pos < total; ) {
        /* Each offset and total are 8-byte aligned, so a tag header fits. */
        const uint8_t *tag = bytes + pos;
        const uint32_t type = u32(tag);
        const size_t size = u32(tag + 4);
        if (size < 8 || size > total - pos)
            return false;
        switch (type) {
        case END:
            return found_map && size == 8 && pos + size == total;
        case MEMORY_MAP:
            if (found_map || !read_map(map, tag, size))
                return false;
            found_map = true;
            break;
        case MODULE: {
            if (size < 17 || tag[size - 1] != 0)
                return false;
            const uint64_t first = u32(tag + 8), last = u32(tag + 12);
            if (last <= first || !add(map, first, last - first, false))
                return false;
            map->modules++;
            break;
        }
        case FRAMEBUFFER: {
            if (size < 32)
                return false;
            const uint64_t length = (uint64_t)u32(tag + 16) * u32(tag + 24);
            if (!length || !add(map, u64(tag + 8), length, false))
                return false;
            break;
        }
        case ACPI_OLD:
        case ACPI_NEW:
            read_rsdp(map, tag + 8, size - 8, type == ACPI_NEW);
            break;
        case EFI_SERVICES_LIVE:
            return false; /* This kernel requires GRUB to exit boot services. */
        default:
            break;
        }
        pos += (size + 7u) & ~(size_t)7;
    }
    return false;
}

static void reset_map(struct boot_map *map)
{
    map->count = map->modules = 0;
    map->acpi_root = 0;
    map->xsdt = false;
}

bool parse_multiboot2(struct boot_map *map, const uint8_t *bytes, size_t available,
                      uint64_t physical, uint64_t kernel_begin, uint64_t kernel_end)
{
    reset_map(map);
    if (parse(map, bytes, available, physical, kernel_begin, kernel_end))
        return true;
    reset_map(map);
    return false;
}
