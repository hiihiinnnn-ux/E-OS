/* SPDX-License-Identifier: Apache-2.0 */
#include "el_system.h"
#include <stdio.h>
#include <stdint.h>
#include <inttypes.h>
#include <sys/sysinfo.h>
#include <unistd.h>

int el_snapshot_json(void) {
    struct sysinfo s;
    long cpus = sysconf(_SC_NPROCESSORS_ONLN);
    if (sysinfo(&s) != 0 || cpus < 1 || s.uptime < 0 || s.mem_unit == 0 ||
        s.totalram == 0 || s.freeram > s.totalram ||
        (uint64_t)s.totalram > UINT64_MAX / s.mem_unit) {
        fputs("EL Core: system metrics unavailable\n", stderr);
        return 1;
    }
    uint64_t total = (uint64_t)s.totalram * s.mem_unit;
    uint64_t free_bytes = (uint64_t)s.freeram * s.mem_unit;
    /* Linux load average, not CPU utilization; fixed-point SI_LOAD_SHIFT. */
    double load = (double)s.loads[0] / (1UL << SI_LOAD_SHIFT);
    /* JSON numbers in bytes; load is scaled to an integer to avoid locale. */
    if (load > 1000000000.0) return 1;
    printf("{\"version\":1,\"cpuOnline\":%ld,\"memoryTotalBytes\":%" PRIu64
           ",\"memoryFreeBytes\":%" PRIu64 ",\"uptimeSeconds\":%ld,\"load1Milli\":%" PRIu64 "}\n",
           cpus, total, free_bytes, s.uptime, (uint64_t)(load * 1000.0));
    return ferror(stdout) ? 1 : 0;
}
