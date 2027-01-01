#include "hal.h"
#include "kernel.h"
#include "x86_64/console.h"
#include "x86_64/io.h"

extern uint8_t kernel_begin[], ro_begin[], data_begin[], kernel_end[], stack_guard[];
extern uint64_t directories[2048];
extern void fatal_exception(void), page_fault(void);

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
    static _Alignas(16) struct gate idt[32];
    for (unsigned i = 0; i < 32; i++) {
        uintptr_t handler = (uintptr_t)(i == 14 ? page_fault : fatal_exception);
        idt[i] = (struct gate){(uint16_t)handler, 8, 0x8e00, (uint16_t)(handler >> 16), 0, 0};
    }
    const struct __attribute__((packed)) {
        uint16_t limit;
        uintptr_t base;
    } descriptor = {sizeof(idt) - 1, (uintptr_t)idt};
    __asm__ volatile ("lidt %0" : : "m"(descriptor) : "memory");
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
   Single CPU with IRQs masked. Serialize this pair before enabling either
   concurrency or interrupts. Only the selector is written, never device data. */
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
    hal_write("ELK: x86_64 Multiboot2\n");
    if (info < PAGE_SIZE || info >= DIRECT_LIMIT || info % 8 ||
        !parse_multiboot2(&map, (const uint8_t *)info, DIRECT_LIMIT - info, info,
                          (uintptr_t)kernel_begin, (uintptr_t)kernel_end))
        return NULL;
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
