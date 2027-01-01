#ifndef EL_KERNEL_HAL_H
#define EL_KERNEL_HAL_H

#include "memory.h"
#include "drivers/pci.h"

/* The architecture entry calls kernel_main with an opaque boot token.
   hal_boot owns early traps, console, firmware decoding and page protection.
   It returns a stable map, or NULL with diagnostics available if possible. */
const struct boot_map *hal_boot(uintptr_t token);
/* Optional platform capability. False leaves id unchanged. */
bool hal_host_bridge(struct pci_identity *id);
bool hal_pci_identity(struct pci_address address, struct pci_identity *id);
bool hal_interactive(void);
int hal_read_byte(void);
uint64_t hal_ticks(void); /* 100 Hz since the interactive timer started. */
_Noreturn void hal_end_session(void);
void hal_write(const char *text);
_Noreturn void hal_halt(void);

/* Borrow an allocated, aligned RAM frame from the early direct map.
   The caller owns the frame. This checks RAM eligibility, not ownership.
   Never use this interface for device registers or firmware tables. */
volatile uint64_t *hal_map_frame(uint64_t physical);

#if defined(EL_TEST_WP) || defined(EL_TEST_NX)
_Noreturn void hal_protection_probe(void);
#endif

#endif
