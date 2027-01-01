#ifndef EL_KERNEL_MEMORY_H
#define EL_KERNEL_MEMORY_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#define PAGE_SIZE 4096u
#define DIRECT_LIMIT (UINT64_C(1) << 32)
#define MAX_REGIONS 512u
#define BOOT_INFO_LIMIT (1024u * 1024u)

/* All ranges are half-open physical byte intervals. */
struct region {
    uint64_t begin;
    uint64_t end;
    bool usable;
};

struct boot_map {
    struct region regions[MAX_REGIONS];
    size_t count;
    size_t modules;
    uint64_t acpi_root; /* Reported physical address only. Never dereference directly. */
    bool xsdt;
};

bool parse_multiboot2(struct boot_map *map, const uint8_t *bytes, size_t available,
                      uint64_t physical, uint64_t kernel_begin, uint64_t kernel_end);

/* Early, single-CPU allocator. One bit per mapped frame, set means free. */
struct frame_pool {
    uint64_t free_bits[DIRECT_LIMIT / PAGE_SIZE / 64];
    size_t cursor;
    size_t remaining;
};

bool frame_is_ram(const struct boot_map *map, uint64_t physical);
void frames_init(struct frame_pool *pool, const struct boot_map *map);
uint64_t frame_take(struct frame_pool *pool);

#endif
