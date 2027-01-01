/* QEMU -kernel only. Consume the Multiboot 1 PC memory map with no
   initrd. The identity-mapped handoff itself is trusted, as for GRUB. */
#include "direct.h"

static uint32_t word(const uint8_t *p)
{
    return p[0] | (uint32_t)p[1] << 8 | (uint32_t)p[2] << 16 | (uint32_t)p[3] << 24;
}

static uint64_t wide(const uint8_t *p)
{
    return word(p) | (uint64_t)word(p + 4) << 32;
}

bool direct_boot_map(struct boot_map *map, uintptr_t info, uintptr_t begin, uintptr_t end)
{
    if (info < PAGE_SIZE || info > DIRECT_LIMIT - 116 || begin >= end || end > DIRECT_LIMIT)
        return false;
    const uint8_t *mb = (const uint8_t *)info;
    const uint32_t flags = word(mb);
    if (!(flags & 0x40) || ((flags & 8) && word(mb + 20)) || (flags & (1u << 12)))
        return false;
    const size_t size = word(mb + 44);
    const uintptr_t base = word(mb + 48);
    if (base < PAGE_SIZE || !size || size > BOOT_INFO_LIMIT || size > DIRECT_LIMIT - base)
        return false;
    map->count = map->modules = 0;
    map->acpi_root = 0;
    map->xsdt = false;
    map->regions[map->count++] = (struct region){0, 0x100000, false};
    map->regions[map->count++] = (struct region){begin, end, false};
    map->regions[map->count++] = (struct region){info, info + 116, false};
    map->regions[map->count++] = (struct region){base, base + size, false};
    for (size_t i = 0; i < size;) {
        if (size - i < 24 || map->count == MAX_REGIONS)
            return false;
        const uint8_t *entry = (const uint8_t *)(base + i);
        const size_t len = word(entry);
        if (len < 20 || len > size - i - 4)
            return false;
        uint64_t start = wide(entry + 4), length = wide(entry + 12);
        if (length > UINT64_MAX - start)
            return false;
        if (length)
            map->regions[map->count++] = (struct region){start, start + length, word(entry + 20) == 1};
        i += len + 4;
    }
    return true;
}
