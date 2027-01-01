/* Single-user monitor with bounded local files. */
#include "hal.h"
#include "kernel.h"
#include "notes.h"

enum { LINE = 128 };
static struct note notes[SLOTS];
static enum storage_mode mode;

static void storage_status(void)
{
    switch (mode) {
    case VOLATILE: hal_write("RAM only. Files disappear on exit.\n"); break;
    case PERSISTENT: hal_write("EL Notes: persistent virtual disk. Changes save automatically.\n"); break;
    case RECOVERED: hal_write("EL Notes: recovered one valid copy. Check files before editing.\n"); break;
    case LOCKED: hal_write("Storage error. Changes blocked. Check your disk backup.\n"); break;
    }
}

static size_t length(const char *s)
{
    size_t n = 0;
    while (s[n])
        n++;
    return n;
}

static bool equal(const char *a, const char *b)
{
    while (*a && *a == *b) {
        a++;
        b++;
    }
    return *a == *b;
}

static char *skip(char *s)
{
    while (*s == ' ')
        s++;
    return s;
}

static char *token(char **rest)
{
    char *start = skip(*rest), *p = start;
    while (*p && *p != ' ')
        p++;
    if (*p)
        *p++ = 0;
    *rest = skip(p);
    return start;
}

static void list(void)
{
    size_t count = 0;
    for (size_t i = 0; i < SLOTS; i++) {
        if (!notes[i].name[0])
            continue;
        hal_write(notes[i].name);
        hal_write("  ");
        kernel_number(length(notes[i].text));
        hal_write(" bytes\n");
        count++;
    }
    kernel_number(count);
    hal_write(mode == VOLATILE ? "/16 RAM files\n" : "/16 files\n");
}

static void copy_note(struct note *to, const struct note *from)
{
    for (size_t i = 0; i < NAME; i++)
        to->name[i] = from->name[i];
    for (size_t i = 0; i < CAPACITY; i++)
        to->text[i] = from->text[i];
}

static void save(struct note *file, const struct note *prior, const char *message)
{
    if (mode != VOLATILE) {
        if (!notes_commit(notes)) {
            copy_note(file, prior);
            mode = LOCKED;
            hal_write("Save unconfirmed. Session change undone. Reopen to verify disk.\n");
            return;
        }
        mode = PERSISTENT;
    }
    hal_write(message);
}

static void file_command(const char *cmd, char *args)
{
    char *name = token(&args);
    bool append = equal(cmd, "append"), write = equal(cmd, "write") || append;
    bool copying = equal(cmd, "cp"), moving = equal(cmd, "mv");
    if (mode == LOCKED && !equal(cmd, "cat")) {
        storage_status();
        return;
    }
    if (!valid_name(name) || ((copying || moving) ? !valid_name(args) :
                             write ? !*args : *args != 0)) {
        hal_write("Usage: write/append NAME TEXT or cat/rm NAME or cp/mv FROM TO\n");
        return;
    }
    struct note *file = NULL, *empty = NULL;
    for (size_t i = 0; i < SLOTS; i++) {
        if ((copying || moving) && equal(notes[i].name, args)) {
            hal_write("Destination already exists\n");
            return;
        }
        if (equal(notes[i].name, name))
            file = &notes[i];
        if (!empty && !notes[i].name[0])
            empty = &notes[i];
    }
    if (!file && !write) {
        hal_write("File not found\n");
        return;
    }
    struct note prior;
    if (copying || moving) {
        struct note *target = copying ? empty : file;
        if (!target) {
            hal_write("Directory full\n");
            return;
        }
        copy_note(&prior, target);
        if (copying)
            copy_note(target, file);
        for (size_t i = 0; i <= length(args); i++)
            target->name[i] = args[i];
        save(target, &prior, copying ? "Copied\n" : "Renamed\n");
    } else if (equal(cmd, "cat")) {
        hal_write(file->text);
        hal_write("\n");
    } else if (equal(cmd, "rm")) {
        copy_note(&prior, file);
        file->name[0] = file->text[0] = 0;
        save(file, &prior, "Removed\n");
    } else {
        if (!file)
            file = empty;
        if (!file) {
            hal_write(mode == VOLATILE ? "RAM directory full\n" : "Directory full\n");
            return;
        }
        size_t n = append ? length(file->text) : 0;
        const size_t bytes = length(args);
        if (n + (n != 0) + bytes >= CAPACITY) {
            hal_write("File too large (1023 bytes max)\n");
            return;
        }
        copy_note(&prior, file);
        for (size_t i = 0; name[i]; i++)
            file->name[i] = name[i];
        file->name[length(name)] = 0;
        if (n)
            file->text[n++] = '\n';
        for (size_t i = 0; i <= bytes; i++)
            file->text[n + i] = args[i];
        save(file, &prior, mode == VOLATILE ? "Saved in RAM\n" : "Saved to EL Notes\n");
    }
}

static void hex(uint16_t n, unsigned digits)
{
    char buf[5];
    buf[digits] = 0;
    while (digits) {
        buf[--digits] = "0123456789abcdef"[n & 15];
        n >>= 4;
    }
    hal_write(buf);
}

static const char *category(uint16_t code)
{
    switch (code >> 8) {
    case 1: return "storage";
    case 2: return "network";
    case 3: return "display";
    case 4: return "multimedia";
    case 6: return "bridge";
    case 12: return "serial bus";
    default: return "other";
    }
}

static void pci_list(void)
{
    unsigned count = 0;
    hal_write("PCI bus 00   vendor:device  class\n");
    for (uint8_t slot = 0; slot < 32; slot++) {
        for (uint8_t fn = 0; fn < 8; fn++) {
            struct pci_identity id;
            if (!hal_pci_identity((struct pci_address){0, slot, fn}, &id))
                continue;
            hal_write("00:");
            hex(slot, 2);
            hal_write(".");
            hex(fn, 1);
            hal_write("      ");
            hex(id.vendor, 4);
            hal_write(":");
            hex(id.device, 4);
            hal_write("      ");
            hex(id.class_code, 4);
            hal_write(" ");
            hal_write(category(id.class_code));
            hal_write("\n");
            count++;
        }
    }
    kernel_number(count);
    hal_write(" PCI functions\n");
}

static void execute(char *line, size_t pages)
{
    char *cmd = token(&line);
    if (!*cmd)
        return;
    if (equal(cmd, "echo")) {
        hal_write(line);
        hal_write("\n");
    } else if (equal(cmd, "write") || equal(cmd, "append") ||
             equal(cmd, "rm") || equal(cmd, "cat") || equal(cmd, "cp") || equal(cmd, "mv"))
        file_command(cmd, line);
    else if (*line)
        hal_write("Unexpected arguments. Type help.\n");
    else if (equal(cmd, "storage"))
        storage_status();
    else if (equal(cmd, "help"))
        hal_write("System    mem  uptime  pci  clear  exit\n"
                  "Files     ls  write NAME TEXT  append NAME TEXT  cat NAME  rm NAME\n"
                  "          cp FROM TO  mv FROM TO  storage (check persistence)\n"
                  "Terminal  echo TEXT  help  Backspace  Ctrl+U (cancel line)\n"
                  "ASCII only. 127 bytes per command.\n");
    else if (equal(cmd, "mem")) {
        kernel_number(pages);
        hal_write(" free frames / ");
        kernel_number(pages * (PAGE_SIZE / 1024));
        hal_write(" KiB available below 4 GiB\n");
    } else if (equal(cmd, "uptime")) {
        uint64_t ticks = hal_ticks();
        kernel_number(ticks / 100);
        hal_write(" s / ");
        kernel_number(ticks);
        hal_write(" ticks at 100 Hz\n");
    } else if (equal(cmd, "pci"))
        pci_list();
    else if (equal(cmd, "clear"))
        hal_write("\033[2J\033[H");
    else if (equal(cmd, "ls"))
        list();
    else if (equal(cmd, "exit")) {
        hal_write(mode == VOLATILE ? "Session ended. RAM files discarded.\n" : "Session ended.\n");
        hal_end_session();
    } else
        hal_write("Unknown command. Type help.\n");
}

_Noreturn void shell_run(size_t free_pages)
{
    char line[LINE];
    size_t used = 0;
    bool invalid = false, cr = false;
    mode = notes_open(hal_notes_disk(), notes);
    hal_write("\nEL Kernel / x86_64\n");
    storage_status();
    hal_write("Type help for commands.\n\nel> ");
    for (;;) {
        int ch = hal_read_byte();
        if (ch == -1)
            hal_halt();
        if (cr && ch == '\n') {
            cr = false;
            continue;
        }
        cr = ch == '\r';
        if (cr || ch == '\n' || ch == 21 || ch == 3) {
            hal_write("\n");
            if (ch == 21 || ch == 3)
                hal_write("Cancelled\n");
            else if (invalid)
                hal_write("Line rejected (too long or invalid input)\n");
            else {
                line[used] = 0;
                execute(line, free_pages);
            }
            invalid = false;
            used = 0;
            hal_write("el> ");
        } else if (!invalid && (ch == 8 || ch == 127)) {
            if (used) {
                --used;
                hal_write("\b \b");
            }
        } else if (ch < 32 || ch > 126 || used >= LINE - 1) {
            invalid = true; /* Never execute a truncated command. */
        } else if (!invalid) {
            line[used++] = (char)ch;
            char echo[] = {(char)ch, 0};
            hal_write(echo);
        }
    }
}
