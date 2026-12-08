# Development

Use a disposable Linux VM or suitable isolated environment. WSL2 is fine for editing and core/runtime tests; ISO construction and boot verification belong in a suitable Linux VM or CI. Never modify host disks, bootloader or BIOS.

Install a C11 compiler, make and Node.js 24. No third-party JavaScript dependencies are required for this slice; Node executes erasable TypeScript natively. The pnpm workspace layout is prepared but no dependency installation or lockfile is needed yet; static compiler checking is a future CI task.

```sh
make test test-runtime
```

As a normal non-root user in a desktop Linux session with a private XDG_RUNTIME_DIR:

```sh
npm run runtime
# In another terminal:
npm run elctl -- system.version
npm run elctl -- system.snapshot
npm run elctl -- apps.list
```

Stop the runtime with Ctrl+C. If the runtime crashed and left a stale socket, verify no live service owns it before manually removing it. No auto-delete.

Next: TypeScript compiler CI, process metrics, compositor spike, native shell, Debian live-build, QEMU boot, app authentication. No ISO distributed.
