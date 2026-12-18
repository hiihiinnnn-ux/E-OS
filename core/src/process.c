/* SPDX-License-Identifier: Apache-2.0 */
#define _POSIX_C_SOURCE 200809L
#include "el_system.h"
#include <dirent.h>
#include <errno.h>
#include <fcntl.h>
#include <limits.h>
#include <stdint.h>
#include <inttypes.h>
#include <time.h>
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

/* Separate bounded response; v1 system.processes remains unchanged. */
#define EL_METRIC_LIMIT 20
#define EL_SAFE_INTEGER UINT64_C(9007199254740991)
struct metric_entry {
    long pid;
    char name[EL_NAME_LIMIT+1];
    uint64_t start_ticks, cpu_ticks, rss_bytes;
};
static int parse_counter(const char *s, uint64_t *out) {
    if (!s || !*s) return 0;
    for (const char *p=s; *p; ++p) if (*p<'0' || *p>'9') return 0;
    errno=0;
    uintmax_t n=strtoumax(s,NULL,10);
    if (errno || n>EL_SAFE_INTEGER) return 0;
    *out=(uint64_t)n;
    return 1;
}
/* /proc/PID/stat has a parenthesized comm which may contain spaces, ')',
 * and newlines. Only the final ')' terminates it; fields after it are numeric
 * except the single state character. Open through the checked directory fd. */
static int read_metric(int procfd, const char *dir, long pid, uint64_t page_size,
                       struct metric_entry *out) {
    int fd=openat(procfd,dir,O_RDONLY|O_DIRECTORY|O_NOFOLLOW|O_CLOEXEC);
    if (fd<0) return 0;
    struct stat st;
    if (fstat(fd,&st)!=0 || st.st_uid!=geteuid()) { close(fd); return 0; }
    int statfd=openat(fd,"stat",O_RDONLY|O_NOFOLLOW|O_CLOEXEC);
    if (statfd<0) { close(fd); return 0; }
    char raw[4096];
    size_t length=0;
    while (length<sizeof(raw)-1) {
        ssize_t n=read(statfd,raw+length,sizeof(raw)-1-length);
        if (n<0 && errno==EINTR) continue;
        if (n<0) { close(statfd); close(fd); return 0; }
        if (n==0) break;
        length+=(size_t)n;
    }
    close(statfd);
    /* Recheck ownership on the same opened process directory. */
    int same_owner=fstat(fd,&st)==0 && st.st_uid==geteuid();
    close(fd);
    if (!same_owner || length==0 || length==sizeof(raw)-1) return 0;
    raw[length]='\0';
    char *open=strchr(raw,'('), *end=strrchr(raw,')');
    if (!open || !end || open<=raw || end<=open || end[1]!=' ') return 0;
    char *pid_end=NULL;
    errno=0;
    long actual=strtol(raw,&pid_end,10);
    if (errno || actual!=pid || pid_end!=open-1 || *pid_end!=' ') return 0;
    size_t name_len=(size_t)(end-open-1);
    if (name_len>EL_NAME_LIMIT) name_len=EL_NAME_LIMIT;
    for (size_t i=0;i<name_len;++i) {
        unsigned char c=(unsigned char)open[i+1];
        out->name[i]=c>=32 && c<=126 && c!='"' && c!='\\' ? (char)c : '?';
    }
    out->name[name_len]='\0';
    char *save=NULL;
    char *word=strtok_r(end+2," \t\n",&save);
    if (!word || strlen(word)!=1) return 0;
    uint64_t utime=0,stime=0,start=0,rss=0;
    for (int field=4;field<=24;++field) {
        word=strtok_r(NULL," \t\n",&save);
        if (!word) return 0;
        uint64_t *target=field==14?&utime:field==15?&stime:field==22?&start:field==24?&rss:NULL;
        if (target && !parse_counter(word,target)) return 0;
    }
    if (stime>EL_SAFE_INTEGER-utime || rss>EL_SAFE_INTEGER/page_size) return 0;
    out->pid=pid;
    out->start_ticks=start;
    out->cpu_ticks=utime+stime;
    out->rss_bytes=rss*page_size;
    return 1;
}
static int less_useful(const struct metric_entry *a,const struct metric_entry *b) {
    return a->rss_bytes<b->rss_bytes || (a->rss_bytes==b->rss_bytes && a->pid>b->pid);
}
static int compare_metric_pid(const void *a,const void *b) {
    long left=((const struct metric_entry *)a)->pid;
    long right=((const struct metric_entry *)b)->pid;
    return (left>right)-(left<right);
}
int el_process_metrics_json(void) {
    long page_size=sysconf(_SC_PAGESIZE), hz=sysconf(_SC_CLK_TCK);
    struct timespec now;
    if (page_size<=0 || hz<=0 || hz>1000000 || clock_gettime(CLOCK_MONOTONIC,&now)!=0 ||
        now.tv_sec<0 || (uint64_t)now.tv_sec>(EL_SAFE_INTEGER-999)/1000) return 1;
    uint64_t sample_ms=(uint64_t)now.tv_sec*1000+(uint64_t)now.tv_nsec/1000000;
    if (!sample_ms) return 1;
    DIR *proc=opendir("/proc");
    if (!proc) return 1;
    struct metric_entry items[EL_METRIC_LIMIT];
    size_t count=0,observed=0;
    int scan_error=0;
    for (;;) {
        errno=0;
        struct dirent *ent=readdir(proc);
        if (!ent) { scan_error=errno; break; }
        long pid=parse_pid(ent->d_name);
        struct metric_entry item;
        if (!pid || !read_metric(dirfd(proc),ent->d_name,pid,(uint64_t)page_size,&item)) continue;
        ++observed;
        if (count<EL_METRIC_LIMIT) items[count++]=item;
        else {
            size_t worst=0;
            for (size_t i=1;i<count;++i) if (less_useful(&items[i],&items[worst])) worst=i;
            if (less_useful(&items[worst],&item)) items[worst]=item;
        }
    }
    closedir(proc);
    if (scan_error) return 1;
    qsort(items,count,sizeof(items[0]),compare_metric_pid);
    printf("{\"version\":1,\"observed\":%zu,\"truncated\":%s,\"sampleMs\":%" PRIu64
           ",\"ticksPerSecond\":%ld,\"processes\":[",observed,observed>count?"true":"false",sample_ms,hz);
    for (size_t i=0;i<count;++i)
        printf("%s{\"pid\":%ld,\"name\":\"%s\",\"startTicks\":%" PRIu64
               ",\"cpuTicks\":%" PRIu64 ",\"rssBytes\":%" PRIu64 "}",
               i?",":"",items[i].pid,items[i].name,items[i].start_ticks,items[i].cpu_ticks,items[i].rss_bytes);
    puts("]}");
    return ferror(stdout)?1:0;
}
