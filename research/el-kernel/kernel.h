#ifndef EL_KERNEL_CORE_H
#define EL_KERNEL_CORE_H

#include <stdint.h>
#include <stddef.h>

void kernel_number(uint64_t n);
_Noreturn void shell_run(size_t free_pages);

_Noreturn void kernel_main(uintptr_t token);
_Noreturn void kernel_fault_report(uint64_t error, uint64_t address);
_Noreturn void kernel_finish(const char *message);

#endif
