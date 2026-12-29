#include "memory.h"

extern uint8_t kernel_begin[], ro_begin[], data_begin[], kernel_end[], stack_guard[];
extern uint64_t directories[2048];
extern void fatal_exception(void), page_fault(void);

static struct boot_map map;
static struct frame_pool frames;
static _Alignas(PAGE_SIZE) uint64_t tables[1024];
#ifdef EL_TEST_NX
static volatile uint8_t data_probe = 0xc3; /* RET if the CPU executes data. */
#endif

static inline void out(uint16_t port, uint8_t value)
{
    __asm__ volatile ("outb %0, %1" : : "a"(value), "Nd"(port));
}

static inline uint8_t in(uint16_t port)
{
    uint8_t value;
    __asm__ volatile ("inb %1, %0" : "=a"(value) : "Nd"(port));
    return value;
}

static void serial_init(void)
{
    out(0x3f9, 0);
    out(0x3fb, 0x80);
    out(0x3f8, 1); /* COM1, 115200 baud, 8N1 */
    out(0x3f9, 0);
    out(0x3fb, 3);
    out(0x3fa, 7);
    out(0x3fc, 3);
}

static void print(const char *s)
{
    while (*s) {
        unsigned tries = 100000;
        while (!(in(0x3fd) & 0x20))
            if (!--tries)
                return;
        out(0x3f8, (uint8_t)*s++);
    }
}

static void number(uint64_t n)
{
    char digits[21];
    size_t i = sizeof(digits) - 1;
    digits[i] = 0;
    do {
        digits[--i] = (char)('0' + n % 10);
        n /= 10;
    } while (n);
    print(digits + i);
}

static _Noreturn void finish(const char *message)
{
    print(message);
    for (;;)
        __asm__ volatile ("cli; hlt");
}

_Noreturn void kernel_fault(uint64_t error, uint64_t address)
{
#ifdef EL_TEST_WP
    if (error == 3 && address == (uintptr_t)kernel_begin)
        finish("ELK: write protection fault verified\n");
#elif defined(EL_TEST_NX)
    if (error == 17 && address == (uintptr_t)&data_probe)
        finish("ELK: execute disable fault verified\n");
#endif
    print("ELK: exception error=");
    number(error);
    print(" address=");
    number(address);
    finish("\nELK: FAIL exception\n");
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

_Noreturn void kernel_main(uintptr_t info)
{
    serial_init();
    install_exceptions();
    print("ELK: x86_64 Multiboot2\n");
    if (info < PAGE_SIZE || info >= DIRECT_LIMIT || info % 8 ||
        !parse_multiboot2(&map, (const uint8_t *)info, DIRECT_LIMIT - info, info,
                          (uintptr_t)kernel_begin, (uintptr_t)kernel_end))
        finish("ELK: FAIL invalid boot information\n");

    protect_pages();
    frames_init(&frames, &map);
    bool high_ram = false;
    for (size_t i = 0; i < map.count; i++)
        if (map.regions[i].usable && map.regions[i].end > DIRECT_LIMIT)
            high_ram = true;
    print("ELK: free_pages=");
    number(frames.remaining);
    print(" modules=");
    number(map.modules);
    print(" high_ram=");
    number(high_ram);
    print(" acpi_root=");
    print(map.xsdt ? "xsdt\n" : map.acpi_root ? "rsdt\n" : "none\n");
    const uint64_t first = frame_take(&frames), second = frame_take(&frames);
    if (!first || !second || first == second)
        finish("ELK: FAIL insufficient memory\n");

    volatile uint64_t *a = (volatile uint64_t *)(uintptr_t)first;
    volatile uint64_t *b = (volatile uint64_t *)(uintptr_t)second;
    *a = first;
    *b = second;
    if (*a != first || *b != second)
        finish("ELK: FAIL frame isolation\n");
    *a = *b = 0;
#ifdef EL_TEST_WP
    __asm__ volatile ("movb $0, (%0)" : : "r"(kernel_begin) : "memory");
    finish("ELK: FAIL kernel text writable\n");
#elif defined(EL_TEST_NX)
    __asm__ volatile ("call *%0" : : "r"(&data_probe) : "memory");
    finish("ELK: FAIL kernel data executable\n");
#else
    finish("ELK: PASS frame isolation\n");
#endif
}
