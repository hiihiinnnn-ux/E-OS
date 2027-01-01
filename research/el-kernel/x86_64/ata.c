/* QEMU PC lab only. Polled primary master, single-sector LBA28. */
#include "block.h"
#include "x86_64/io.h"
#include <stddef.h>

enum { DATA = 0x1f0, COUNT = 0x1f2, LOW = 0x1f3, MID = 0x1f4, HIGH = 0x1f5,
       DRIVE = 0x1f6, COMMAND = 0x1f7, ALT = 0x3f6 };
enum { BUSY = 0x80, FAULT = 0x20, DRQ = 8, ERROR = 1 };

static void settle(void)
{
    for (unsigned i = 0; i < 4; i++)
        (void)in8(ALT);
}

static bool ready(bool data)
{
    settle();
    for (unsigned i = 0; i < 1000000; i++) {
        uint8_t s = in8(COMMAND);
        if (s == 0xff || !s)
            return false;
        if (s & BUSY)
            continue;
        if (s & (FAULT | ERROR))
            return false;
        if (!!(s & DRQ) == data)
            return true;
    }
    return false;
}

static void receive(uint8_t *data)
{
    for (unsigned i = 0; i < SECTOR; i += 2) {
        uint16_t value;
        __asm__ volatile ("inw %1, %0" : "=a"(value) : "Nd"((uint16_t)DATA) : "memory");
        data[i] = (uint8_t)value;
        data[i + 1] = (uint8_t)(value >> 8);
    }
}

static bool begin(uint32_t lba, uint8_t command)
{
    if (lba >= LAB_SECTORS || !ready(false))
        return false;
    out8(DRIVE, 0xe0);
    settle();
    out8(COUNT, 1);
    out8(LOW, (uint8_t)lba);
    out8(MID, (uint8_t)(lba >> 8));
    out8(HIGH, 0);
    out8(COMMAND, command);
    return ready(true);
}

static bool read_sector(uint32_t lba, uint8_t *data)
{
    if (!begin(lba, 0x20))
        return false;
    receive(data);
    return ready(false);
}

static bool write_sector(uint32_t lba, const uint8_t *data)
{
    /* Neither the volume marker nor space outside the two banks is writable. */
    if (lba < 1 || lba > 68 || !begin(lba, 0x30))
        return false;
    for (unsigned i = 0; i < SECTOR; i += 2) {
        uint16_t value = (uint16_t)(data[i] | ((unsigned)data[i + 1] << 8));
        __asm__ volatile ("outw %0, %1" : : "a"(value), "Nd"((uint16_t)DATA) : "memory");
    }
    return ready(false);
}

static bool flush(void)
{
    if (!ready(false))
        return false;
    out8(COMMAND, 0xe7);
    return ready(false);
}

const struct block_io *hal_notes_disk(void)
{
    static const struct block_io disk = {read_sector, write_sector, flush};
    static const char serial[] = "ELNOTES0000000000001";
    _Static_assert(sizeof(serial) == 21, "ATA serial length");
    uint8_t id[SECTOR];
    out8(DRIVE, 0xa0);
    settle();
    if (!in8(COMMAND) || in8(COMMAND) == 0xff)
        return NULL;
    out8(ALT, 2); /* Polling only. */
    out8(COUNT, 0);
    out8(LOW, 0);
    out8(MID, 0);
    out8(HIGH, 0);
    out8(COMMAND, 0xec);
    if (!ready(true))
        return NULL;
    receive(id);
    if (!ready(false) || !(id[99] & 2) || id[120] || id[121] != 8 || id[122] || id[123])
        return NULL;
    for (unsigned i = 0; i < 20; i++)
        if (id[20 + (i ^ 1u)] != (uint8_t)serial[i])
            return NULL;
    return &disk;
}
