OUTPUT_FORMAT(elf64-x86-64)
ENTRY(_start)
PHDRS
{
    code PT_LOAD FLAGS(5);
    constants PT_LOAD FLAGS(4);
    data PT_LOAD FLAGS(6);
}
SECTIONS
{
    . = 0x200000;
    kernel_begin = .;
    .text : { KEEP(*(.multiboot2)) *(.text.boot) *(.text .text.*) } :code
    . = ALIGN(4096);
    ro_begin = .;
    .rodata : { *(.rodata .rodata.*) } :constants
    . = ALIGN(4096);
    data_begin = .;
    .data : { *(.data .data.*) } :data
    .bss (NOLOAD) : { *(.bss .bss.*) *(COMMON) } :data
    kernel_end = ALIGN(4096);
    ASSERT(kernel_end <= 0x400000, "kernel exceeds bootstrap executable window")
    /DISCARD/ : { *(.eh_frame*) *(.comment) *(.note*) }
}
