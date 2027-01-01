#ifndef EL_DIRECT_H
#define EL_DIRECT_H
#include "memory.h"

bool direct_boot_map(struct boot_map *map, uintptr_t info, uintptr_t begin, uintptr_t end);
#endif
