#!/bin/sh
cd "$(dirname "$0")" || exit 1
umask 077
if [ ! -e el-notes.img ] && [ ! -L el-notes.img ]; then
    if [ ! -f blank.img ] || [ -L blank.img ] || [ "$(stat -c %s blank.img)" != 1048576 ]; then
        echo "Missing or invalid blank.img. Extract the full lab bundle." >&2
        exit 1
    fi
    (set -C; cat blank.img > el-notes.img) || exit 1
fi
if [ ! -f el-notes.img ] || [ -L el-notes.img ] || [ "$(stat -c '%s:%h' el-notes.img)" != "1048576:1" ]; then
    echo "Expected a private 1 MiB el-notes.img regular file. No changes made." >&2
    exit 1
fi
qemu-system-x86_64 -machine pc -accel tcg -cpu qemu64 -m 128 -smp 1 -nic none -monitor none -display none -serial stdio -no-reboot -kernel ./el-kernel.elf -blockdev driver=file,node-name=backing,filename=el-notes.img -blockdev driver=raw,file=backing,node-name=notes -device ide-hd,drive=notes,bus=ide.0,unit=0,serial=ELNOTES0000000000001 -device isa-debug-exit,iobase=0xf4,iosize=0x04
status=$?
[ "$status" = 33 ] && exit 0
exit "$status"
