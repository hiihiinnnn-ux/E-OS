/* Link the real kernel core to a hosted platform with no privileged I/O. */
#include "hal.h"
#include "kernel.h"
#include "drivers/uart16550.h"
#include <assert.h>
#include <setjmp.h>
#include <stdio.h>
#include <string.h>

static struct boot_map map;
static jmp_buf stopped;
static char output[512];
static uint64_t backing[2];
static unsigned mapped;
enum scenario { NORMAL, INVALID_BOOT, MISSING_MAPPING, ALIAS };
static enum scenario mode;

const struct boot_map *hal_boot(uintptr_t token)
{
    assert(token == 42);
    return mode == INVALID_BOOT ? NULL : &map;
}

bool hal_host_bridge(struct pci_identity *id)
{
    (void)id;
    return false; /* Core must run even on a platform without PCI. */
}

void hal_write(const char *text)
{
    assert(strlen(output) + strlen(text) < sizeof(output));
    strcat(output, text);
}

_Noreturn void hal_halt(void)
{
    longjmp(stopped, 1);
}

volatile uint64_t *hal_map_frame(uint64_t physical)
{
    assert(frame_is_ram(&map, physical));
    assert(mapped < 2 && physical == (mapped + 1) * PAGE_SIZE);
    unsigned index = mapped++;
    if (mode == MISSING_MAPPING && index == 1)
        return NULL;
    return &backing[mode == ALIAS ? 0 : index];
}

static void run(enum scenario test, const char *expected, unsigned calls)
{
    mode = test;
    output[0] = 0;
    mapped = 0;
    backing[0] = backing[1] = UINT64_MAX;
    if (!setjmp(stopped))
        kernel_main(42);
    assert(strstr(output, expected) && mapped == calls);
    if (test == NORMAL)
        assert(!backing[0] && !backing[1] && !strstr(output, "FAIL"));
    if (test == MISSING_MAPPING)
        assert(backing[0] == UINT64_MAX);
}

static void memory_tests(void)
{
    map.count = 1;
    map.regions[0] = (struct region){0, 3 * PAGE_SIZE, true};
    run(NORMAL, "PASS frame isolation", 2);
    run(INVALID_BOOT, "FAIL invalid boot information", 0);
    run(MISSING_MAPPING, "FAIL invalid frame mapping", 2);
    run(ALIAS, "FAIL frame isolation", 2);

    assert(!frame_is_ram(&map, 0));
    assert(!frame_is_ram(&map, PAGE_SIZE + 1));
    assert(!frame_is_ram(&map, 3 * PAGE_SIZE));
    assert(!frame_is_ram(&map, DIRECT_LIMIT));
    assert(!frame_is_ram(&map, UINT64_MAX - PAGE_SIZE + 1));
    map.count = 2;
    map.regions[1] = (struct region){2 * PAGE_SIZE - 1, 2 * PAGE_SIZE, false};
    assert(!frame_is_ram(&map, PAGE_SIZE));
    assert(frame_is_ram(&map, 2 * PAGE_SIZE));
    map.regions[0] = map.regions[1];
    map.regions[1] = (struct region){0, UINT64_MAX, true};
    assert(!frame_is_ram(&map, PAGE_SIZE));
    assert(frame_is_ram(&map, DIRECT_LIMIT - PAGE_SIZE));
    map.regions[1] = (struct region){PAGE_SIZE + 1, 3 * PAGE_SIZE - 1, true};
    assert(!frame_is_ram(&map, 2 * PAGE_SIZE));
}

struct bus {
    unsigned reads, writes;
    uint8_t status, reg[9], value[9];
};

static uint8_t read_status(void *context, uint8_t reg)
{
    struct bus *bus = context;
    assert(reg == 5);
    bus->reads++;
    return bus->status;
}

static void record(void *context, uint8_t reg, uint8_t value)
{
    struct bus *bus = context;
    assert(bus->writes < 9);
    bus->reg[bus->writes] = reg;
    bus->value[bus->writes++] = value;
}

static void uart_tests(void)
{
    struct bus bus = {.status = 0xff};
    const struct uart_io io = {&bus, read_status, record};
    assert(!uart16550_init(NULL));
    assert(!uart16550_init(&io) && !bus.writes);
    bus.status = 0;
    assert(uart16550_init(&io));
    const uint8_t regs[] = {3, 1, 3, 0, 1, 3, 2, 4};
    const uint8_t values[] = {3, 0, 0x83, 1, 0, 3, 7, 3};
    assert(bus.writes == sizeof(regs));
    assert(!memcmp(bus.reg, regs, sizeof(regs)));
    assert(!memcmp(bus.value, values, sizeof(values)));
    bus.reads = 0;
    assert(!uart16550_putc(&io, 'X', 0) && !bus.reads);
    assert(!uart16550_putc(&io, 'X', 3) && bus.reads == 3 && bus.writes == 8);
    bus.status = 0xff;
    assert(!uart16550_putc(&io, 'X', 3) && bus.reads == 4 && bus.writes == 8);
    bus.status = 0x20;
    assert(uart16550_putc(&io, 'E', 1));
    assert(bus.writes == 9 && bus.reg[8] == 0 && bus.value[8] == 'E');
}

static uint32_t slot_id;
static unsigned reads;
static bool fail_class;

static bool config_read(struct pci_address address, uint8_t offset, uint32_t *word)
{
    assert(address.bus == 2 && address.slot == 31 && address.function == 7);
    assert(offset == 0 || offset == 8);
    ++reads;
    if (offset == 8 && fail_class)
        return false;
    *word = offset == 0 ? slot_id : UINT32_C(0x06000001);
    return true;
}

static void pci_tests(void)
{
    struct pci_address address = {2, 31, 7};
    struct pci_identity id = {1, 2, 3};
    assert(!pci_identify(config_read, (struct pci_address){2, 32, 0}, &id));
    assert(!pci_identify(config_read, (struct pci_address){2, 0, 8}, &id));
    assert(!pci_identify(NULL, address, &id));
    assert(!pci_identify(config_read, address, NULL));
    assert(!reads);
    slot_id = UINT32_MAX;
    assert(!pci_identify(config_read, address, &id) && reads == 1);
    slot_id = 0;
    assert(!pci_identify(config_read, address, &id) && reads == 2);
    slot_id = UINT32_C(0x12348086);
    fail_class = true;
    assert(!pci_identify(config_read, address, &id) && reads == 4);
    assert(id.vendor == 1 && id.device == 2 && id.class_code == 3);
    fail_class = false;
    assert(pci_identify(config_read, address, &id) && reads == 6);
    assert(id.vendor == 0x8086 && id.device == 0x1234 && id.class_code == 0x0600);
}

int main(void)
{
    memory_tests();
    uart_tests();
    pci_tests();
    puts("EL Kernel: hosted HAL, checked RAM frames, PCI and UART tests passed");
    return 0;
}
