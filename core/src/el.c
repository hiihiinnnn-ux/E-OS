/* SPDX-License-Identifier: Apache-2.0 */
#include "el_system.h"
#include <stdio.h>
#include <string.h>
#include <sys/utsname.h>

int main(int argc, char **argv) {
    if (argc != 2) {
        fprintf(stderr, "Usage: el --version | --system | --snapshot-json | --processes-json | --process-metrics-json\n");
        return 2;
    }
    if (strcmp(argv[1], "--version") == 0) {
        puts("EL-OS 0.0.3 (Genesis)");
        return 0;
    }
    if (strcmp(argv[1], "--system") == 0) {
        struct utsname u;
        if (uname(&u) != 0) { perror("uname"); return 1; }
        printf("Kernel: %s %s\nArchitecture: %s\n", u.sysname, u.release, u.machine);
        return 0;
    }
    if (strcmp(argv[1], "--snapshot-json") == 0) return el_snapshot_json();
    if (strcmp(argv[1], "--processes-json") == 0) return el_processes_json();
    if (strcmp(argv[1], "--process-metrics-json") == 0) return el_process_metrics_json();
    fprintf(stderr, "Unknown option\n");
    return 2;
}
