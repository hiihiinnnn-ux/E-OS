#ifndef EL_UART16550_H
#define EL_UART16550_H

#include <stdbool.h>
#include <stdint.h>

/* Register offsets are logical UART registers. The bus adapter supplies
   addressing, access width and ordering. */
struct uart_io {
    void *context;
    uint8_t (*read)(void *context, uint8_t reg);
    void (*write)(void *context, uint8_t reg, uint8_t value);
};

bool uart16550_init(const struct uart_io *io);
bool uart16550_putc(const struct uart_io *io, uint8_t byte, unsigned polls);

#endif
