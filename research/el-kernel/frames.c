#include "memory.h"

#define WORDS (DIRECT_LIMIT / PAGE_SIZE / 64)

/* Mirror allocator policy: one usable region must contain the whole frame,
   and even one overlapping reserved byte vetoes it. Never trust a hole. */
bool frame_is_ram(const struct boot_map *map, uint64_t physical)
{
    if (!map || map->count > MAX_REGIONS || !physical ||
        physical % PAGE_SIZE || physical >= DIRECT_LIMIT)
        return false;
    const uint64_t end = physical + PAGE_SIZE;
    bool found = false;
    for (size_t i = 0; i < map->count; i++) {
        const struct region r = map->regions[i];
        if (r.begin >= r.end)
            continue;
        if (!r.usable && r.begin < end && r.end > physical)
            return false;
        if (r.usable && r.begin <= physical && r.end >= end)
            found = true;
    }
    return found;
}

static void apply(struct frame_pool *pool, struct region r)
{
    if (r.begin >= DIRECT_LIMIT)
        return;
    if (r.end > DIRECT_LIMIT)
        r.end = DIRECT_LIMIT;

    /* Free only complete frames. Even one reserved byte excludes a frame. */
    size_t first = (size_t)((r.begin + (r.usable ? PAGE_SIZE - 1 : 0)) / PAGE_SIZE);
    const size_t end = (size_t)((r.end + (r.usable ? 0 : PAGE_SIZE - 1)) / PAGE_SIZE);
    while (first < end) {
        const size_t word = first / 64;
        const size_t next = (word + 1) * 64;
        uint64_t mask = UINT64_MAX << (first % 64);
        if (end < next)
            mask &= UINT64_MAX >> (next - end);
        if (r.usable)
            pool->free_bits[word] |= mask;
        else
            pool->free_bits[word] &= ~mask;
        first = next;
    }
}

void frames_init(struct frame_pool *pool, const struct boot_map *map)
{
    pool->cursor = pool->remaining = 0;
    for (size_t i = 0; i < WORDS; i++)
        pool->free_bits[i] = 0;

    /* Reserved ranges always win, independent of firmware ordering. */
    for (size_t i = 0; i < map->count; i++)
        if (map->regions[i].usable)
            apply(pool, map->regions[i]);
    for (size_t i = 0; i < map->count; i++)
        if (!map->regions[i].usable)
            apply(pool, map->regions[i]);

    pool->free_bits[0] &= ~UINT64_C(1); /* Zero is the exhaustion sentinel. */
    for (size_t i = 0; i < WORDS; i++)
        for (uint64_t bits = pool->free_bits[i]; bits; bits &= bits - 1)
            pool->remaining++;
}

uint64_t frame_take(struct frame_pool *pool)
{
    while (pool->cursor < WORDS && !pool->free_bits[pool->cursor])
        pool->cursor++;
    if (pool->cursor == WORDS)
        return 0;

    uint64_t bits = pool->free_bits[pool->cursor];
    size_t index = pool->cursor * 64;
    pool->free_bits[pool->cursor] = bits & (bits - 1);
    while (!(bits & 1)) {
        index++;
        bits >>= 1;
    }
    pool->remaining--;
    return index * PAGE_SIZE;
}
