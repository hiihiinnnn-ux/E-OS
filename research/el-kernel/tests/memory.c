#include "memory.h"
#include <assert.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static struct frame_pool pool;
static struct boot_map map;
static uint8_t raw[16384];
static uint8_t *const data = raw + 1; /* Host pointer deliberately unaligned. */

static void put(size_t pos, uint64_t value, size_t width)
{
    for (size_t i = 0; i < width; i++)
        data[pos + i] = (uint8_t)(value >> (8 * i));
}

static void tag(size_t pos, uint32_t type, uint32_t size)
{
    put(pos, type, 4);
    put(pos + 4, size, 4);
}

static void entry(size_t pos, uint64_t start, uint64_t length, uint32_t type)
{
    put(pos, start, 8);
    put(pos + 8, length, 8);
    put(pos + 16, type, 4);
}

static void fixture(void)
{
    memset(raw, 0, sizeof(raw));
    put(0, 192, 4);
    tag(8, 3, 17); /* One module with empty command line. */
    put(16, 0x103003, 4);
    put(20, 0x104001, 4);
    tag(32, 6, 112);
    put(40, 32, 4); /* Extended stride. */
    put(44, 1, 4);
    entry(48, 0x101001, 1, 3);
    entry(80, 0, 0x108fff, 1);
    entry(112, 0x101000, 0x5000, 1);
    tag(144, 8, 32);
    put(152, 0x106000, 8);
    put(160, 256, 4);
    put(168, 16, 4);
    tag(176, 1000, 8); /* Unknown, safely skipped. */
    tag(184, 0, 8);
}

static bool parse(size_t bytes)
{
    return parse_multiboot2(&map, data, bytes, 0x105000, 0x100000, 0x100001);
}

static void boot_tests(void)
{
    fixture();
    assert(parse(192) && map.modules == 1);
    frames_init(&pool, &map);
    assert(pool.remaining == 2);
    assert(frame_take(&pool) == 0x102000);
    assert(frame_take(&pool) == 0x107000);
    assert(!frame_take(&pool) && !frame_take(&pool) && !pool.remaining);

    for (size_t n = 0; n < 192; n++)
        assert(!parse(n));
    /* Supply only the declared bytes, so ASan can detect a read past a tag. */
    for (size_t n = 16; n < 192; n += 8) {
        uint8_t *prefix = malloc(n);
        assert(prefix);
        memcpy(prefix, data, n);
        prefix[0] = (uint8_t)n;
        assert(!parse_multiboot2(&map, prefix, n, 0x105000, 0x100000, 0x100001));
        free(prefix);
    }
    assert(!parse_multiboot2(&map, data, 192, 0x105001, 0x100000, 0x101000));
    assert(!parse_multiboot2(&map, data, 192, DIRECT_LIMIT - 8, 0x100000, 0x101000));
    assert(!parse_multiboot2(&map, data, 192, 0x100008, 0x100000, 0x101000));

    const struct { size_t pos; uint32_t value; } invalid[] = {
        {0, 0}, {0, 191}, {0, BOOT_INFO_LIMIT + 8}, {12, 16}, {20, 0x103002},
        {24, 1}, {32, 99}, {36, UINT32_MAX}, {40, 0}, {40, 8}, {40, 25},
        {40, 40}, {148, 16}, {168, 0}, {176, 6}, {176, 18}, {176, 0},
        {180, 7}, {184, 99}, {188, 9}
    };
    for (size_t i = 0; i < sizeof(invalid) / sizeof(invalid[0]); i++) {
        fixture();
        put(invalid[i].pos, invalid[i].value, 4);
        assert(!parse(192) && !map.count && !map.modules);
    }
    fixture();
    entry(48, UINT64_MAX - 4, 5, 1);
    assert(!parse(192));
    fixture();
    put(152, UINT64_MAX, 8);
    assert(!parse(192));

    /* Never silently drop a late reservation at the region limit. */
    memset(raw, 0, sizeof(raw));
    const uint32_t length = MAX_REGIONS * 24;
    put(0, length + 32, 4);
    tag(8, 6, length + 16);
    put(16, 24, 4);
    for (size_t i = 0; i < MAX_REGIONS; i++)
        entry(24 + 24 * i, i * PAGE_SIZE, PAGE_SIZE, 2);
    tag(length + 24, 0, 8);
    assert(!parse(length + 32) && !map.count);
    frames_init(&pool, &map);
    assert(!frame_take(&pool));
}

static void checksum(uint8_t *p, size_t length, size_t field)
{
    p[field] = 0;
    for (size_t i = 0; i < length; i++)
        if (i != field)
            p[field] = (uint8_t)(p[field] - p[i]);
}

static void acpi_tests(void)
{
    fixture();
    put(0, 272, 4);
    tag(184, 14, 28);
    memcpy(data + 192, "RSD PTR ", 8);
    put(208, 0xf0000, 4);
    checksum(data + 192, 20, 8);
    tag(216, 15, 44);
    memcpy(data + 224, "RSD PTR ", 8);
    data[239] = 2;
    put(244, 36, 4);
    put(248, DIRECT_LIMIT + PAGE_SIZE, 8);
    checksum(data + 224, 20, 8);
    checksum(data + 224, 36, 32);
    tag(264, 0, 8);
    assert(parse(272) && map.xsdt && map.acpi_root == DIRECT_LIMIT + PAGE_SIZE);

    data[256]++; /* Bad extended checksum must leave the legacy pointer intact. */
    assert(parse(272) && !map.xsdt && map.acpi_root == 0xf0000);
    data[200]++;
    assert(parse(272) && !map.acpi_root);
    put(244, UINT32_MAX, 4);
    assert(parse(272) && !map.acpi_root);
    put(244, 36, 4);
    data[224] = 'X';
    checksum(data + 224, 20, 8);
    checksum(data + 224, 36, 32);
    assert(parse(272) && !map.acpi_root);
}

static void allocator_tests(void)
{
    map.count = 3;
    map.regions[0] = (struct region){0, UINT64_MAX, true};
    map.regions[1] = (struct region){PAGE_SIZE, DIRECT_LIMIT - PAGE_SIZE, false};
    map.regions[2] = (struct region){DIRECT_LIMIT, UINT64_MAX, true};
    frames_init(&pool, &map);
    assert(pool.remaining == 1);
    assert(frame_take(&pool) == DIRECT_LIMIT - PAGE_SIZE);
    assert(!frame_take(&pool));

    /* Compare against a per-frame reference across bitmap word boundaries. */
    map.count = 4;
    for (size_t offset = 0; offset < 130; offset++) {
        const uint64_t start = offset * PAGE_SIZE;
        map.regions[0] = (struct region){start + 1, start + 3 * PAGE_SIZE, false};
        map.regions[1] = (struct region){PAGE_SIZE + 1, 194 * PAGE_SIZE, true};
        map.regions[2] = (struct region){64 * PAGE_SIZE, 130 * PAGE_SIZE, true};
        map.regions[3] = (struct region){191 * PAGE_SIZE, 193 * PAGE_SIZE + 1, false};
        frames_init(&pool, &map);
        size_t count = pool.remaining;
        for (size_t page = 2; page < 191; page++) {
            if (page >= offset && page < offset + 3)
                continue;
            assert(frame_take(&pool) == page * PAGE_SIZE);
            assert(pool.remaining == --count);
        }
        assert(!count && !frame_take(&pool));
    }
}

int main(void)
{
    boot_tests();
    acpi_tests();
    allocator_tests();
    puts("EL Kernel: boot map and frame allocation tests passed");
    return 0;
}
