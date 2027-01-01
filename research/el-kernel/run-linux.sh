#!/bin/sh
cd "$(dirname "$0")" || exit 1
qemu-system-x86_64 -machine pc -accel tcg -cpu qemu64 -m 128 -smp 1 -nic none -monitor none -display none -serial stdio -no-reboot -kernel ./el-kernel.elf -device isa-debug-exit,iobase=0xf4,iosize=0x04
status=$?
[ "$status" = 33 ] && exit 0
exit "$status"
