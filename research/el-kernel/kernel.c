#include "hal.h"
#include "kernel.h"

static struct frame_pool frames;

void kernel_number(uint64_t n)
{
    char digits[21];
    size_t i = sizeof(digits) - 1;
    digits[i] = 0;
    do {
        digits[--i] = (char)('0' + n % 10);
        n /= 10;
    } while (n);
    hal_write(digits + i);
}

_Noreturn void kernel_finish(const char *message)
{
    hal_write(message);
    hal_halt();
}

_Noreturn void kernel_fault_report(uint64_t error, uint64_t address)
{
    hal_write("ELK: exception error=");
    kernel_number(error);
    hal_write(" address=");
    kernel_number(address);
    kernel_finish("\nELK: FAIL exception\n");
}

_Noreturn void kernel_main(uintptr_t token)
{
    const struct boot_map *map = hal_boot(token);
    if (!map)
        kernel_finish("ELK: FAIL invalid boot information\n");

    struct pci_identity bridge;
    if (hal_host_bridge(&bridge)) {
        hal_write("ELK: pci_host_vendor=");
        kernel_number(bridge.vendor);
        hal_write(" device=");
        kernel_number(bridge.device);
        hal_write("\n");
    }

    frames_init(&frames, map);
    bool high_ram = false;
    for (size_t i = 0; i < map->count; i++)
        if (map->regions[i].usable && map->regions[i].end > DIRECT_LIMIT)
            high_ram = true;
    hal_write("ELK: free_pages=");
    kernel_number(frames.remaining);
    hal_write(" modules=");
    kernel_number(map->modules);
    hal_write(" high_ram=");
    kernel_number(high_ram);
    hal_write(" acpi_root=");
    hal_write(map->xsdt ? "xsdt\n" : map->acpi_root ? "rsdt\n" : "none\n");
    const uint64_t first = frame_take(&frames), second = frame_take(&frames);
    if (!first || !second || first == second)
        kernel_finish("ELK: FAIL insufficient memory\n");

    volatile uint64_t *a = hal_map_frame(first);
    volatile uint64_t *b = hal_map_frame(second);
    if (!a || !b)
        kernel_finish("ELK: FAIL invalid frame mapping\n");
    *a = first;
    *b = second;
    if (*a != first || *b != second)
        kernel_finish("ELK: FAIL frame isolation\n");
    *a = *b = 0;
#if defined(EL_TEST_WP) || defined(EL_TEST_NX)
    hal_protection_probe();
#else
    hal_write("ELK: PASS frame isolation\n");
    if (hal_interactive())
        shell_run(frames.remaining);
    hal_halt();
#endif
}
