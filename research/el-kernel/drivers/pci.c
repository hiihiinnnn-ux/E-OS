#include "drivers/pci.h"

bool pci_identify(pci_read32_fn read32, struct pci_address address, struct pci_identity *id)
{
    uint32_t ids, class_rev;
    if (!read32 || !id || address.slot >= 32 || address.function >= 8 ||
        !read32(address, 0, &ids) || (uint16_t)ids == UINT16_MAX || !(uint16_t)ids ||
        !read32(address, 8, &class_rev) || class_rev == UINT32_MAX)
        return false;
    *id = (struct pci_identity){
        .vendor = (uint16_t)ids,
        .device = (uint16_t)(ids >> 16),
        .class_code = (uint16_t)(class_rev >> 16)
    };
    return true;
}
