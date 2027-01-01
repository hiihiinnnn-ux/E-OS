/* Two banks, each a header followed by 33 data sectors. The header is
   committed last. Never format unknown media or trust offsets from disk. */
#include "notes.h"
#include <stddef.h>

enum { BANK = 34, PAYLOAD = 33 * SECTOR, DISK_RECORD = NAME + CAPACITY };
_Static_assert(SLOTS * DISK_RECORD <= PAYLOAD, "notes exceed bank");
static uint8_t body[PAYLOAD];
static const struct block_io *io;
static uint32_t generation, active;

static uint32_t get32(const uint8_t *p)
{
    return p[0] | (uint32_t)p[1] << 8 | (uint32_t)p[2] << 16 | (uint32_t)p[3] << 24;
}

static void put32(uint8_t *p, uint32_t value)
{
    for (unsigned i = 0; i < 4; i++)
        p[i] = (uint8_t)(value >> (8 * i));
}

static uint32_t crc(uint32_t state, const uint8_t *p, size_t size)
{
    for (size_t i = 0; i < size; i++) {
        state ^= p[i];
        for (unsigned bit = 0; bit < 8; bit++)
            state = (state >> 1) ^ ((state & 1) ? UINT32_C(0xedb88320) : 0);
    }
    return state;
}

static uint32_t checksum(const uint8_t *header)
{
    return ~crc(crc(UINT32_MAX, header, 12), body, PAYLOAD);
}

static bool prefix(const uint8_t *p, const char *s)
{
    while (*s)
        if (*p++ != (uint8_t)*s++)
            return false;
    return true;
}

static bool terminated(const uint8_t *p, size_t limit)
{
    for (size_t i = 0; i < limit; i++) {
        if (!p[i])
            return true;
        if (p[i] != '\n' && (p[i] < 32 || p[i] > 126))
            return false;
    }
    return false;
}

static bool valid_body(void)
{
    for (size_t i = 0; i < SLOTS; i++) {
        const uint8_t *r = body + i * DISK_RECORD;
        if (!r[0])
            continue;
        if (!terminated(r, NAME) || !valid_name((const char *)r) ||
            !terminated(r + NAME, CAPACITY))
            return false;
        for (size_t j = 0; j < i; j++) {
            const uint8_t *prior = body + j * DISK_RECORD;
            size_t n = 0;
            while (r[n] && r[n] == prior[n])
                n++;
            if (r[n] == prior[n])
                return false;
        }
    }
    return true;
}

static void load(struct note *notes)
{
    for (size_t i = 0; i < SLOTS; i++) {
        const uint8_t *r = body + i * DISK_RECORD;
        notes[i].name[0] = notes[i].text[0] = 0;
        if (!r[0])
            continue;
        for (size_t j = 0; j < NAME; j++)
            if (!(notes[i].name[j] = (char)r[j]))
                break;
        for (size_t j = 0; j < CAPACITY; j++)
            if (!(notes[i].text[j] = (char)r[NAME + j]))
                break;
    }
}

enum storage_mode notes_open(const struct block_io *device, struct note *notes)
{
    io = NULL;
    generation = active = 0;
    if (!device)
        return VOLATILE;
    uint8_t header[SECTOR];
    if (!device->read(0, header) || !prefix(header, "EL-NOTES-LAB-v1\n"))
        return LOCKED;
    bool damaged = false;
    for (uint32_t bank = 1; bank <= 1 + BANK; bank += BANK) {
        if (!device->read(bank, header))
            return LOCKED;
        for (uint32_t i = 0; i < BANK - 1; i++)
            if (!device->read(bank + i + 1, body + i * SECTOR))
                return LOCKED;
        const uint32_t seq = get32(header + 8);
        if (!prefix(header, "ELNOTE01") || !seq ||
            get32(header + 12) != checksum(header) || !valid_body()) {
            damaged = true;
            continue;
        }
        if (seq > generation) {
            load(notes);
            active = bank;
            generation = seq;
        }
    }
    if (!active || generation == UINT32_MAX)
        return LOCKED;
    io = device;
    return damaged ? RECOVERED : PERSISTENT;
}

bool notes_commit(const struct note *notes)
{
    if (!io || generation == UINT32_MAX)
        return false;
    for (size_t i = 0; i < PAYLOAD; i++)
        body[i] = 0;
    for (size_t i = 0; i < SLOTS; i++) {
        if (!notes[i].name[0])
            continue;
        uint8_t *r = body + i * DISK_RECORD;
        for (size_t j = 0; j < NAME && notes[i].name[j]; j++)
            r[j] = (uint8_t)notes[i].name[j];
        for (size_t j = 0; j < CAPACITY && notes[i].text[j]; j++)
            r[NAME + j] = (uint8_t)notes[i].text[j];
    }
    if (!valid_body())
        return false;
    uint8_t header[SECTOR];
    for (size_t i = 0; i < SECTOR; i++)
        header[i] = i < 8 ? (uint8_t)"ELNOTE01"[i] : 0;
    put32(header + 8, generation + 1);
    put32(header + 12, checksum(header));
    const uint32_t target = active == 1 ? 1 + BANK : 1;
    for (uint32_t i = 0; i < BANK - 1; i++)
        if (!io->write(target + i + 1, body + i * SECTOR))
            return false;
    if (!io->flush() || !io->write(target, header) || !io->flush())
        return false;
    active = target;
    generation++;
    return true;
}

bool valid_name(const char *name)
{
    if (!*name || (name[0] == '.' && (!name[1] || (name[1] == '.' && !name[2]))))
        return false;
    for (size_t i = 0; i < NAME; i++) {
        const char c = name[i];
        if (!c)
            return true;
        if (!(c >= 'a' && c <= 'z') && !(c >= 'A' && c <= 'Z') &&
            !(c >= '0' && c <= '9') && c != '.' && c != '-' && c != '_')
            return false;
    }
    return false;
}
