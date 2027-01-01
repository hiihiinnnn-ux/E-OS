#ifndef EL_KERNEL_PCI_H
#define EL_KERNEL_PCI_H

#include <stdbool.h>
#include <stdint.h>

struct pci_address {
    uint8_t bus, slot, function;
};

struct pci_identity {
    uint16_t vendor, device, class_code;
};

/* Conventional PCI configuration header, with byte offsets. */
typedef bool (*pci_read32_fn)(struct pci_address address, uint8_t offset, uint32_t *word);

bool pci_identify(pci_read32_fn read32, struct pci_address address, struct pci_identity *id);

#endif
