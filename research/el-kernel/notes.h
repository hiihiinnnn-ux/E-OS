#ifndef EL_NOTES_H
#define EL_NOTES_H

#include "block.h"

enum { SLOTS = 16, NAME = 24, CAPACITY = 1024 };
struct note {
    char name[NAME];
    char text[CAPACITY];
};

enum storage_mode { VOLATILE, PERSISTENT, RECOVERED, LOCKED };
enum storage_mode notes_open(const struct block_io *device, struct note *notes);
bool notes_commit(const struct note *notes);
bool valid_name(const char *name);

#endif
