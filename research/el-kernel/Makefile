WARN := -Wall -Wextra -Werror -Wconversion -Wshadow -Wstrict-prototypes
COMMON := -I. -std=c17 $(WARN)
KFLAGS := $(COMMON) -O2 -m64 -ffreestanding -fno-pie -fno-stack-protector \
          -fno-asynchronous-unwind-tables -fno-unwind-tables -mno-red-zone -mgeneral-regs-only
LDFLAGS := -m elf_x86_64 -nostdlib -z max-page-size=4096 -z noexecstack \
           --fatal-warnings --build-id=none -T x86_64/kernel.ld
OBJS := build/entry.o build/multiboot2.o build/frames.o

.PHONY: all test check boot
all: build/kernel.elf

build:
	mkdir -p $@

build/entry.o: x86_64/entry.S | build
	$(CC) -m64 -c $< -o $@

build/%.o: %.c memory.h | build
	$(CC) $(KFLAGS) -c $< -o $@

build/wp.o: PROBE := -DEL_TEST_WP
build/nx.o: PROBE := -DEL_TEST_NX
build/kernel.o build/wp.o build/nx.o: x86_64/kernel.c memory.h | build
	$(CC) $(KFLAGS) $(PROBE) -c $< -o $@

build/%.elf: build/%.o $(OBJS) x86_64/kernel.ld
	$(LD) $(LDFLAGS) $(filter %.o,$^) -o $@
	grub-file --is-x86-multiboot2 $@
	readelf -W -l $@

build/test-memory: tests/memory.c multiboot2.c frames.c memory.h | build
	$(CC) $(COMMON) -O1 -g -fno-omit-frame-pointer -fsanitize=address,undefined \
		-fno-sanitize-recover=all $(filter %.c,$^) -o $@

test: build/test-memory
	./build/test-memory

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
