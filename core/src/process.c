/* SPDX-License-Identifier: Apache-2.0 */
#define _POSIX_C_SOURCE 200809L
#include "el_system.h"
#include <dirent.h>
#include <errno.h>
#include <fcntl.h>
#include <limits.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>

#define EL_PROCESS_LIMIT 32
#define EL_NAME_LIMIT 16
struct process_entry { long pid; char name[EL_NAME_LIMIT+1]; };

static long parse_pid(const char *name) {
    if (!*name) return 0;
    for (const char *p = name; *p; ++p)
        if (*p < '0' || *p > '9') return 0;
    errno = 0;
    long pid = strtol(name, NULL, 10);
    return errno || pid <= 0 || pid > INT_MAX ? 0 : pid;
}
static int compare_pid(const void *a, const void *b) {
    long left = ((const struct process_entry *)a)->pid;
    long right = ((const struct process_entry *)b)->pid;
    return (left > right) - (left < right);
}
/* Open a proc directory before reading comm, and check its owner. No argv,
 * environment, executable path, or information from other UID-owned directories. */
static int read_entry(int procfd, const char *dir, long pid, struct process_entry *out) {
    int fd = openat(procfd, dir, O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC);
    if (fd < 0) return 0;
    struct stat st;
    if (fstat(fd, &st) != 0 || st.st_uid != geteuid()) { close(fd); return 0; }
    int comm = openat(fd, "comm", O_RDONLY | O_NOFOLLOW | O_CLOEXEC);
    close(fd);
    if (comm < 0) return 0;
    char raw[EL_NAME_LIMIT+1];
    ssize_t n = read(comm, raw, sizeof(raw));
    close(comm);
    if (n <= 0) return 0;
    if (raw[n-1] == '\n') --n;
    if (n > EL_NAME_LIMIT) n = EL_NAME_LIMIT;
    out->pid = pid;
    for (ssize_t i = 0; i < n; ++i) {
        unsigned char c = (unsigned char)raw[i];
        out->name[i] = c >= 32 && c <= 126 && c != '"' && c != '\\' ? (char)c : '?';
    }
    out->name[n] = '\0';
    return 1;
}
int el_processes_json(void) {
    DIR *proc = opendir("/proc");
    if (!proc) { perror("opendir /proc"); return 1; }
    struct process_entry items[EL_PROCESS_LIMIT];
    size_t count = 0, observed = 0;
    int scan_error = 0;
    for (;;) {
        errno = 0;
        struct dirent *ent = readdir(proc);
        if (!ent) { scan_error = errno; break; }
        long pid = parse_pid(ent->d_name);
        struct process_entry item;
        if (!pid || !read_entry(dirfd(proc), ent->d_name, pid, &item)) continue;
        ++observed;
        if (count < EL_PROCESS_LIMIT) items[count++] = item;
        else {
            size_t highest = 0;
            for (size_t i = 1; i < count; ++i)
                if (items[i].pid > items[highest].pid) highest = i;
            if (pid < items[highest].pid) items[highest] = item;
        }
    }
    closedir(proc);
    if (scan_error) { fputs("EL Core: process scan failed\n", stderr); return 1; }
    qsort(items, count, sizeof(items[0]), compare_pid);
    printf("{\"version\":1,\"observed\":%zu,\"truncated\":%s,\"processes\":[", observed,
           observed > count ? "true" : "false");
    for (size_t i = 0; i < count; ++i)
        printf("%s{\"pid\":%ld,\"name\":\"%s\"}", i ? "," : "", items[i].pid, items[i].name);
    puts("]}");
    return ferror(stdout) ? 1 : 0;
}
