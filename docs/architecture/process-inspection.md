# EL Core process inspection (Genesis)

`./build/el --processes-json` and `npm run elctl -- system.processes` provide a bounded read-only snapshot of process directories owned by the effective UID of the native helper. A non-root runtime invokes only the fixed native option. The list returns the 32 lowest PIDs among successfully inspected entries, sorted, with a sanitized process comm name (not a command line). The observed count and truncation flag describe the scan, not an atomic total. Linux proc ownership may differ from the process's actual UID and entries can disappear; inaccessible entries are omitted. Do not interpret this as an exhaustive or privileged process inventory.

No environment variables, command-line arguments, signal dispatch, process termination, or unrestricted shell execution are exposed. Names are ASCII-sanitized, validated again in TypeScript, and constrained to fit the existing IPC frame. A future graphical process list must preserve the same bounds and display truncation explicitly.

## Live task metrics

`./build/el --process-metrics-json` and `npm run elctl -- system.processMetrics` expose a separate, bounded read-only response from Linux `/proc/PID/stat`. Each result includes the process PID, sanitized comm, start-time ticks, cumulative user + system CPU ticks, and resident-set size (RSS) bytes. No child CPU, virtual memory, command line, environment, or signals are collected. The core checks each opened directory's effective-user ownership before and after reading; inaccessible, invalid and exited entries are omitted.

The response selects up to 20 successfully inspected processes with the highest RSS (ties prefer lower PID), sorted by PID on the wire; observed/truncated describe the non-atomic scan. The selection is not an exhaustive process list. The old `system.processes` method remains unchanged. Both responses fit the existing 4096-byte frame without increasing runtime limits.

Task Manager samples the new method every two seconds while live refresh is enabled. It estimates CPU utilization from tick deltas divided by elapsed monotonic time and tick frequency; 100% means one logical CPU, so a multithreaded process can exceed 100%. Sampling is approximate because scanning takes time. New/reused PIDs, different start ticks, counter resets, unavailable responses and unusually short intervals require a fresh baseline. RSS includes resident shared pages and is not a measure of exclusive physical memory. Sort by RAM, CPU or PID and filter by process name or PID. No termination or privilege escalation is added.
