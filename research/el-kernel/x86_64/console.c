#include "hal.h"
#include "drivers/uart16550.h"
#include "x86_64/console.h"
#include "x86_64/io.h"

enum { DEBUG_PORT = 0xe9, POLL_LIMIT = 100000 };
static uint16_t com1 = 0x3f8;

static uint8_t read_register(void *context, uint8_t reg)
{
    return in8((uint16_t)(*(const uint16_t *)context + reg));
}

static void write_register(void *context, uint8_t reg, uint8_t byte)
{
    out8((uint16_t)(*(const uint16_t *)context + reg), byte);
}

static const struct uart_io serial = {&com1, read_register, write_register};
static enum { SILENT, SERIAL, DEBUGCON } console;

static void fallback(void)
{
    /* QEMU isa-debugcon readback, only for this virtual research platform. */
    console = in8(DEBUG_PORT) == DEBUG_PORT ? DEBUGCON : SILENT;
}

void x86_console_init(void)
{
    if (uart16550_init(&serial))
        console = SERIAL;
    else
        fallback();
    /* GRUB can leave a cursor-control sequence on the current line. */
    if (console != SILENT)
        hal_write(console == SERIAL ? "\nELK: console=uart16550\n" :
                                      "\nELK: console=debugcon\n");
}

bool x86_has_serial(void)
{
    return console == SERIAL;
}

int hal_read_byte(void)
{
    if (!x86_has_serial())
        return -1;
    for (;;) {
        uint8_t status = serial.read(serial.context, 5);
        if (status == 0xff)
            return -1;
        if (status & 0x1e) {
            (void)serial.read(serial.context, 0);
            return -2; /* Discard a damaged command, including overrun. */
        }
        if (status & 1)
            return serial.read(serial.context, 0);
        __asm__ volatile ("hlt" : : : "memory"); /* IRQ0 wakes the CPU. */
    }
}

void hal_write(const char *text)
{
    while (*text) {
        const uint8_t byte = (uint8_t)*text++;
        if (byte == '\n' && console == SERIAL &&
            !uart16550_putc(&serial, '\r', POLL_LIMIT))
            fallback();
        if (console == SERIAL) {
            if (uart16550_putc(&serial, byte, POLL_LIMIT))
                continue;
            fallback(); /* Stop polling a dead UART, retain the pending byte. */
        }
        if (console == SILENT)
            return;
        out8(DEBUG_PORT, byte);
    }
}
