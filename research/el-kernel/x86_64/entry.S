/* GRUB Multiboot2 i386 handoff, including GRUB's EFI boot-services exit. */
.section .multiboot2,"a"
.balign 8
#ifdef EL_DIRECT
    /* QEMU -kernel uses a Multiboot 1 ELF32 transport for the same long mode code. */
    .long 0x1badb002, 2, -(0x1badb002 + 2)
#else
header:
    .long 0xe85250d6, 0, header_end - header
    .long -(0xe85250d6 + (header_end - header))
    .short 1, 0                   /* Require the memory map. */
    .long 12, 6
    .balign 8
    .short 5, 1                   /* Optional framebuffer, no fixed video mode. */
    .long 20, 0, 0, 0
    .balign 8
    .short 0, 0
    .long 8
header_end:
#endif

.section .text.boot,"ax"
.code32
.global _start
_start:
    cli
    cld
    mov $stack_top, %esp
#ifdef EL_DIRECT
    cmp $0x2badb002, %eax
#else
    cmp $0x36d76289, %eax
#endif
    jne halt
    mov %ebx, %esi                /* CPUID clobbers EBX. */

    /* Require CPUID, PAE, MSRs, long mode and execute disable. */
    pushfl
    pop %eax
    mov %eax, %ecx
    xor $(1 << 21), %eax
    push %eax
    popfl
    pushfl
    pop %eax
    push %ecx
    popfl
    xor %ecx, %eax
    test $(1 << 21), %eax
    jz unsupported
    mov $1, %eax
    cpuid
    and $0x60, %edx
    cmp $0x60, %edx
    jne unsupported
    mov $0x80000000, %eax
    cpuid
    cmp $0x80000001, %eax
    jb unsupported
    mov $0x80000001, %eax
    cpuid
    and $0x20100000, %edx
    cmp $0x20100000, %edx
    jne unsupported

    /* Identity-map 4 GiB using 2048 2 MiB leaves. Only the kernel's
       initial 2 MiB window is executable until C splits it into 4 KiB pages. */
    mov $pml4, %edi
    xor %eax, %eax
    mov $(6 * 1024), %ecx
    rep stosl
    movl $(pdpt + 3), pml4
    xor %ecx, %ecx
    mov $(directories + 3), %eax
1:
    mov %eax, pdpt(,%ecx,8)
    add $4096, %eax
    inc %ecx
    cmp $4, %ecx
    jb 1b
    xor %ecx, %ecx
    mov $0x83, %eax
2:
    mov %eax, directories(,%ecx,8)
    movl $0x80000000, directories+4(,%ecx,8)
    add $0x200000, %eax
    inc %ecx
    cmp $2048, %ecx
    jb 2b
    movl $0, directories+12

    lgdt gdt_pointer
    mov $0x20, %eax               /* PAE, four-level paging. */
    mov %eax, %cr4
    mov $pml4, %eax
    mov %eax, %cr3
    mov $0xc0000080, %ecx
    rdmsr
    or $0x900, %eax               /* EFER.LME | EFER.NXE */
    wrmsr
    mov %cr0, %eax
    or $0x80010000, %eax          /* PG | WP */
    mov %eax, %cr0
    ljmp $8, $long_mode

unsupported:
    /* Port E9 is attached only by the virtual test harness. */
    mov $unsupported_text, %esi
3:
    lodsb
    test %al, %al
    jz halt
    outb %al, $0xe9
    jmp 3b
halt:
    hlt
    jmp halt
unsupported_text:
    .asciz "ELK: unsupported CPU\n"

.code64
long_mode:
    mov $16, %ax
    mov %ax, %ds
    mov %ax, %es
    mov %ax, %ss
    xor %eax, %eax
    mov %ax, %fs
    mov %ax, %gs
    mov $stack_top, %esp
    xor %ebp, %ebp
    mov %esi, %edi
    call kernel_main
    jmp halt

/* Fatal early exceptions never resume. Reset the stack before entering C. */
.global fatal_exception, page_fault
fatal_exception:
    xor %edi, %edi
    xor %esi, %esi
    jmp 4f
page_fault:
    mov (%rsp), %rdi
    mov %cr2, %rsi
4:
    cld
    mov $stack_top, %esp
    call kernel_fault
    jmp halt

/* Only IRQ0 is unmasked. Preserve the interrupted context and acknowledge
   the master PIC. A spurious IRQ7 needs no EOI. */
.global timer_irq, spurious_irq
timer_irq:
    push %rax
    incq timer_ticks(%rip)
    mov $0x20, %al
    outb %al, $0x20
    pop %rax
spurious_irq:
    iretq

.section .rodata
.balign 8
gdt:
    .quad 0, 0x00af9b000000ffff, 0x00cf93000000ffff
gdt_pointer:
    .short gdt_pointer - gdt - 1
    .long gdt

.section .bss
.balign 4096
pml4: .skip 4096
pdpt: .skip 4096
.global directories
directories: .skip 16384
.global stack_guard
stack_guard: .skip 4096
.skip 32768
stack_top:
.section .note.GNU-stack,"",@progbits
