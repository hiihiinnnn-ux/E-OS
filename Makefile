CC ?= cc
CFLAGS ?= -std=c11 -Wall -Wextra -Werror -pedantic -O2
.PHONY: all test test-runtime clean
all: build/el
build/el: core/src/el.c core/src/system.c core/src/process.c core/include/el_system.h
	mkdir -p build
	$(CC) $(CFLAGS) -Icore/include core/src/el.c core/src/system.c core/src/process.c -o $@
test: all
	./build/el --version | grep -Fx 'EL-OS 0.0.4 (Genesis)'
	./build/el --system | grep -q '^Kernel: Linux '
	./build/el --snapshot-json | grep -q '^{"version":1,'
	./build/el --processes-json | grep -q '^{"version":1,'
	./build/el --process-metrics-json | grep -q '^{"version":1,'
	! ./build/el --unknown
test-runtime: all
	npm test
clean:
	rm -rf build
