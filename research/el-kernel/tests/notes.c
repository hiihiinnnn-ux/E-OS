/* Interrupt every stage of a commit on a memory-backed disk. */
#include "notes.h"
#include <assert.h>
#include <stdio.h>
#include <string.h>

static uint8_t image[69][SECTOR], baseline[69][SECTOR];
static struct note files[SLOTS];
static unsigned step, fail_step;
static bool fail_read;

static bool read_block(uint32_t lba, uint8_t *data)
{
    assert(lba < 69);
    if (fail_read && lba == 36)
        return false;
    memcpy(data, image[lba], SECTOR);
    return true;
}

static bool write_block(uint32_t lba, const uint8_t *data)
{
    assert(lba && lba < 69);
    if (++step == fail_step) {
        memcpy(image[lba], data, 9); /* torn sector, including partial header */
        return false;
    }
    memcpy(image[lba], data, SECTOR);
    return true;
}

static bool flush(void) { return ++step != fail_step; }
static const struct block_io disk = {read_block, write_block, flush};

int main(int argc, char **argv)
{
    assert(argc == 2);
    FILE *fp = fopen(argv[1], "rb");
    assert(fp && fread(image, 1, sizeof(image), fp) == sizeof(image));
    fclose(fp);
    assert(notes_open(NULL, files) == VOLATILE);
    assert(notes_open(&disk, files) == PERSISTENT);
    strcpy(files[0].name, "record");
    strcpy(files[0].text, "previous");
    assert(notes_commit(files) && step == 36);
    memcpy(baseline, image, sizeof(image));

    for (fail_step = 1; fail_step <= 36; fail_step++) {
        memcpy(image, baseline, sizeof(image));
        step = 0;
        assert(notes_open(&disk, files) == PERSISTENT);
        assert(!strcmp(files[0].text, "previous"));
        strcpy(files[0].text, "current");
        assert(!notes_commit(files));
        assert(step == fail_step);
        assert(!memcmp((uint8_t *)&image + 35 * SECTOR, (uint8_t *)&baseline + 35 * SECTOR, 34 * SECTOR));
        memset(files, 0, sizeof(files));
        enum storage_mode mode = notes_open(&disk, files);
        assert(mode == PERSISTENT || mode == RECOVERED);
        assert(!strcmp(files[0].name, "record"));
        assert(!strcmp(files[0].text, fail_step == 36 ? "current" : "previous"));
    }
    fail_step = step = 0;
    fail_read = true;
    assert(notes_open(&disk, files) == LOCKED && !notes_commit(files));
    fail_read = false;
    assert(notes_open(&disk, files) == PERSISTENT);
    strcpy(files[1].name, "record");
    assert(!notes_commit(files)); /* duplicate name */
    strcpy(files[1].name, "../invalid");
    assert(!notes_commit(files));
    strcpy(files[1].name, "second");
    strcpy(files[1].text, "\033[2J");
    assert(!notes_commit(files));
    memset(files[1].text, 'a', CAPACITY);
    assert(!notes_commit(files));
    assert(!step);
    image[0][0] = 0;
    assert(notes_open(&disk, files) == LOCKED && !notes_commit(files) && !step);
    puts("PASS 36 interrupted commits, damaged storage and invalid records");
    return 0;
}
