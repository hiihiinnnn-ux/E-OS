WARN := -Wall -Wextra -Werror -Wconversion -Wshadow -Wstrict-prototypes
COMMON := -I. -std=c17 $(WARN)
KFLAGS := $(COMMON) -O2 -m64 -ffreestanding -fno-pie -fno-stack-protector \
          -fno-asynchronous-unwind-tables -fno-unwind-tables -mno-red-zone -mgeneral-regs-only
LDFLAGS := -m elf_x86_64 -nostdlib -z max-page-size=4096 -z noexecstack \
           --fatal-warnings --build-id=none -T x86_64/kernel.ld
OBJS := build/entry.o build/pci.o build/multiboot2.o build/frames.o build/console.o build/uart16550.o
HEADERS := memory.h hal.h kernel.h drivers/pci.h drivers/uart16550.h x86_64/console.h x86_64/io.h
HOSTFLAGS := $(COMMON) -O1 -g -fno-omit-frame-pointer -fsanitize=address,undefined \
             -fno-sanitize-recover=all

.PHONY: all test check boot
all: build/kernel.elf

build:
	mkdir -p $@

build/entry.o: x86_64/entry.S | build
	$(CC) -m64 -c $< -o $@

build/console.o: x86_64/console.c
build/pci.o: drivers/pci.c
build/uart16550.o: drivers/uart16550.c
build/frames.o: frames.c
build/multiboot2.o: multiboot2.c
build/pci.o build/console.o build/uart16550.o build/frames.o build/multiboot2.o: $(HEADERS) | build
	$(CC) $(KFLAGS) -c $(filter %.c,$^) -o $@

# Each probe has separate objects, including when targets build in parallel.
build/wp.elf: PROBE := -DEL_TEST_WP
build/nx.elf: PROBE := -DEL_TEST_NX
build/%.elf: kernel.c x86_64/platform.c $(OBJS) $(HEADERS) x86_64/kernel.ld | build
	$(CC) $(KFLAGS) $(PROBE) -c kernel.c -o build/$*-core.o
	$(CC) $(KFLAGS) $(PROBE) -c x86_64/platform.c -o build/$*-platform.o
	$(LD) $(LDFLAGS) build/$*-core.o build/$*-platform.o $(OBJS) -o $@
	grub-file --is-x86-multiboot2 $@
	readelf -W -l $@

build/test-memory: tests/memory.c multiboot2.c frames.c memory.h | build
	$(CC) $(HOSTFLAGS) $(filter %.c,$^) -o $@

build/test-hal: tests/hal.c kernel.c frames.c drivers/pci.c drivers/uart16550.c $(HEADERS) | build
	$(CC) $(HOSTFLAGS) $(filter %.c,$^) -o $@

test: build/test-memory build/test-hal
	./build/test-memory
	./build/test-hal

build/%.iso: build/%.elf tests/grub.cfg
	mkdir -p build/$*-root/boot/grub
	cp $< build/$*-root/boot/kernel.elf
	cp tests/grub.cfg build/$*-root/boot/grub/grub.cfg
	printf 'EL Kernel module reservation test\n' > build/$*-root/boot/probe
	grub-mkrescue -o $@ build/$*-root

boot: build/kernel.iso build/wp.iso build/nx.iso
	python3 tests/boot.py

check: test boot

.SECONDARY:
.DELETE_ON_ERROR:
