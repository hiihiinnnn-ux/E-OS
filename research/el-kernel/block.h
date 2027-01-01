#ifndef EL_BLOCK_H
#define EL_BLOCK_H

#include <stdbool.h>
#include <stdint.h>

enum { SECTOR = 512, LAB_SECTORS = 2048 };
struct block_io {
    bool (*read)(uint32_t lba, uint8_t *data);
    bool (*write)(uint32_t lba, const uint8_t *data);
    bool (*flush)(void);
};

/* Only direct QEMU builds supply the dedicated notes device. */
const struct block_io *hal_notes_disk(void);

#endif
