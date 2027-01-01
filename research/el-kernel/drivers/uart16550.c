#include "drivers/uart16550.h"

enum { DATA = 0, IER = 1, FIFO = 2, LINE = 3, MODEM = 4, STATUS = 5 };
enum { TX_EMPTY = 0x20, DIVISOR_LATCH = 0x80 };

bool uart16550_init(const struct uart_io *io)
{
    if (!io || !io->read || !io->write ||
        io->read(io->context, STATUS) == UINT8_MAX)
        return false; /* Typical floating bus. Do not program an absent port. */

    io->write(io->context, LINE, 3); /* 8N1, clear DLAB before touching IER. */
    io->write(io->context, IER, 0);
    io->write(io->context, LINE, DIVISOR_LATCH | 3);
    io->write(io->context, DATA, 1); /* Divisor 1, standard PC clock. */
    io->write(io->context, IER, 0);
    io->write(io->context, LINE, 3);
    io->write(io->context, FIFO, 7);
    io->write(io->context, MODEM, 3);
    return true;
}

bool uart16550_putc(const struct uart_io *io, uint8_t byte, unsigned polls)
{
    while (polls) {
        --polls;
        uint8_t status = io->read(io->context, STATUS);
        if (status == UINT8_MAX)
            return false;
        if (status & TX_EMPTY) {
            io->write(io->context, DATA, byte);
            return true;
        }
    }
    return false;
}
