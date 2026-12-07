CC ?= cc
CFLAGS ?= -std=c11 -Wall -Wextra -Werror -pedantic -O2
.PHONY: all test clean
all: build/el
build/el: core/src/el.c
	mkdir -p build
	$(CC) $(CFLAGS) $< -o $@
test: all
	./build/el --version | grep -Fx 'EL-OS 0.0.1-dev (Genesis)'
	./build/el --system | grep -q '^Kernel: Linux '
	! ./build/el --unknown
clean:
	rm -rf build
