# Development

Use a disposable Linux VM or isolated environment. WSL2 is suitable for editing and core/runtime tests; native layer-shell testing needs a compatible Wayland compositor, and ISO boot tests need an isolated VM or CI. Never modify host disks, bootloader or BIOS.

Install a C11 compiler, make and Node.js 24. No third-party JavaScript dependencies are required for the current slice; Node executes erasable TypeScript natively. The pinned pnpm 10.22.0 workspace and frozen lockfile provide development-only TypeScript 5.9.3 and Node declarations. Runtime, protocol, manifests, catalog, UI tokens and tests are checked strictly; GJS/GTK introspection bindings and the native shell still require separate static typing. The native desktop retains its execution smoke tests.

```sh
npm install --global pnpm@10.22.0 --ignore-scripts
pnpm install --frozen-lockfile --ignore-scripts
pnpm typecheck
make test test-runtime
```

As a normal non-root user with a private XDG_RUNTIME_DIR:

```sh
npm run runtime
# In another terminal:
npm run elctl -- system.version
npm run elctl -- system.snapshot
npm run elctl -- apps.list
```

For the native desktop prototype in an isolated Debian Linux VM, install `gjs gir1.2-gtk-3.0 gir1.2-gtklayershell-0.1 gir1.2-soup-3.0 glib-networking sway swaybg librsvg2-common foot`. From a Sway terminal, with runtime running:

```sh
bash scripts/run-desktop.sh
# Or a regular GTK desktop window:
bash scripts/run-desktop.sh --preview
```

Use `sway -c desktop/sway/config` only in a disposable session (not over an existing session); Super+Return opens foot, Super+Left/Right changes workspaces, Super+Shift+E exits that development session. The config does not auto-start the EL shell.

For automated smoke tests on Linux also install `xvfb xauth openssl`. Run `bash scripts/test-desktop.sh preview` and `bash scripts/test-desktop.sh wayland`. These create a temporary runtime directory and terminate only their own processes. The preview also runs the [local intelligence fixture](../architecture/intelligence-connectivity.md).

Stop the runtime with Ctrl+C. After a crash, verify no live service owns a stale socket before manually removing it. No auto-delete.

BIOS ISO boot and installed runtime have been verified in CI (PR #4). Remaining: graphical guest evidence, UEFI, static GJS bindings, compositor/blur spike, full native desktop, AI authentication, licensing and release review. No ISO distributed.
