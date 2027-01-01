#include "hal.h"
#include "block.h"
#ifndef EL_DIRECT
const struct block_io *hal_notes_disk(void) { return NULL; }
#endif
#ifdef EL_DIRECT
#include "direct.h"
#endif
#include "kernel.h"
#include "x86_64/console.h"
#include "x86_64/io.h"

extern uint8_t kernel_begin[], ro_begin[], data_begin[], kernel_end[], stack_guard[];
extern uint64_t directories[2048];
extern void fatal_exception(void), page_fault(void), timer_irq(void), spurious_irq(void);
volatile uint64_t timer_ticks;

static struct boot_map map;
static _Alignas(PAGE_SIZE) uint64_t tables[1024];
#ifdef EL_TEST_NX
static volatile uint8_t data_probe = 0xc3; /* RET if the CPU executes data. */
#endif

_Noreturn void hal_halt(void)
{
    for (;;)
        __asm__ volatile ("cli; hlt");
}

_Noreturn void kernel_fault(uint64_t error, uint64_t address)
{
#ifdef EL_TEST_WP
    if (error == 3 && address == (uintptr_t)kernel_begin)
        kernel_finish("ELK: write protection fault verified\n");
#elif defined(EL_TEST_NX)
    if (error == 17 && address == (uintptr_t)&data_probe)
        kernel_finish("ELK: execute disable fault verified\n");
#endif
    kernel_fault_report(error, address);
}

static void install_exceptions(void)
{
    /* All handlers are in the low 4 GiB, ring 0, no privilege transition. */
    struct gate {
        uint16_t low, selector, attributes, middle;
        uint32_t high, reserved;
    };
    _Static_assert(sizeof(struct gate) == 16, "x86-64 IDT gate");
    static _Alignas(16) struct gate idt[48];
    for (unsigned i = 0; i < 48; i++) {
        uintptr_t handler = (uintptr_t)(i == 14 ? page_fault : fatal_exception);
        if (i == 32)
            handler = (uintptr_t)timer_irq;
        if (i == 39)
            handler = (uintptr_t)spurious_irq;
        idt[i] = (struct gate){(uint16_t)handler, 8, 0x8e00, (uint16_t)(handler >> 16), 0, 0};
    }
    const struct __attribute__((packed)) {
        uint16_t limit;
        uintptr_t base;
    } descriptor = {sizeof(idt) - 1, (uintptr_t)idt};
    __asm__ volatile ("lidt %0" : : "m"(descriptor) : "memory");
}

bool hal_interactive(void)
{
    if (!x86_has_serial())
        return false;
    /* Remap both 8259s, mask everything except PIT channel 0. The only
       interrupt handler touches a counter and the master PIC, never PCI. */
    out8(0x20, 0x11); out8(0xa0, 0x11);
    out8(0x21, 0x20); out8(0xa1, 0x28);
    out8(0x21, 4);    out8(0xa1, 2);
    out8(0x21, 1);    out8(0xa1, 1);
    out8(0x21, 0xff); out8(0xa1, 0xff);
    const uint16_t divisor = 11932;
    out8(0x43, 0x34);
    out8(0x40, (uint8_t)divisor);
    out8(0x40, (uint8_t)(divisor >> 8));
    out8(0x21, 0xfe);
    __asm__ volatile ("sti" : : : "memory");
    return true;
}

uint64_t hal_ticks(void)
{
    return timer_ticks;
}

_Noreturn void hal_end_session(void)
{
#ifdef EL_DIRECT
    /* The direct launcher explicitly attaches QEMU isa-debug-exit. */
    out32(0xf4, 0x10);
#endif
    hal_halt();
}

static void protect_pages(void)
{
    const uint64_t nx = UINT64_C(1) << 63;
    for (size_t i = 1; i < 1024; i++) {
        const uintptr_t p = i * PAGE_SIZE;
        if (p == (uintptr_t)stack_guard)
            continue;
        uint64_t flags = nx | 3; /* Supervisor, writable data, no execution. */
        if (p >= (uintptr_t)kernel_begin && p < (uintptr_t)data_begin)
            flags = p < (uintptr_t)ro_begin ? 1 : nx | 1;
        tables[i] = p | flags;
    }
    directories[0] = (uintptr_t)&tables[0] | 3;
    directories[1] = (uintptr_t)&tables[512] | 3;
    __asm__ volatile ("mov %%cr3, %%rax; mov %%rax, %%cr3" : : : "rax", "memory");
}

/* PCI configuration mechanism 1 on the QEMU PC and Q35 platforms.
   Single CPU, IRQ0 never uses configuration ports. Serialize this pair
   before adding other callers. Only the selector is written, never device data. */
static bool config_read32(struct pci_address address, uint8_t offset, uint32_t *word)
{
    if (!word || address.slot >= 32 || address.function >= 8 || offset % 4)
        return false;
    const uint32_t selector = UINT32_C(0x80000000) | ((uint32_t)address.bus << 16) |
        ((uint32_t)address.slot << 11) | ((uint32_t)address.function << 8) | offset;
    const uint32_t previous = in32(0xcf8);
    out32(0xcf8, selector);
    *word = in32(0xcfc);
    out32(0xcf8, previous);
    return true;
}

bool hal_pci_identity(struct pci_address address, struct pci_identity *id)
{
    return pci_identify(config_read32, address, id);
}

bool hal_host_bridge(struct pci_identity *id)
{
    struct pci_identity found;
    if (!id || !pci_identify(config_read32, (struct pci_address){0, 0, 0}, &found) ||
        found.class_code != 0x0600)
        return false;
    *id = found;
    return true;
}

const struct boot_map *hal_boot(uintptr_t info)
{
    x86_console_init();
    install_exceptions();
#ifdef EL_DIRECT
    hal_write("ELK: x86_64 QEMU direct boot\n");
    if (!direct_boot_map(&map, info, (uintptr_t)kernel_begin, (uintptr_t)kernel_end))
        return NULL;
#else
    hal_write("ELK: x86_64 Multiboot2\n");
    if (info < PAGE_SIZE || info >= DIRECT_LIMIT || info % 8 ||
        !parse_multiboot2(&map, (const uint8_t *)info, DIRECT_LIMIT - info, info,
                          (uintptr_t)kernel_begin, (uintptr_t)kernel_end))
        return NULL;
#endif
    protect_pages();
    return &map;
}

volatile uint64_t *hal_map_frame(uint64_t physical)
{
    if (!frame_is_ram(&map, physical))
        return NULL;
    return (volatile uint64_t *)(uintptr_t)physical; /* Early identity map. */
}

#if defined(EL_TEST_WP) || defined(EL_TEST_NX)
_Noreturn void hal_protection_probe(void)
{
#ifdef EL_TEST_WP
    __asm__ volatile ("movb $0, (%0)" : : "r"(kernel_begin) : "memory");
    kernel_finish("ELK: FAIL kernel text writable\n");
#elif defined(EL_TEST_NX)
    __asm__ volatile ("call *%0" : : "r"(&data_probe) : "memory");
    kernel_finish("ELK: FAIL kernel data executable\n");
#endif
}
#endif
