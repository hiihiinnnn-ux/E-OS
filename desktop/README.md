# EL Desktop

Native TypeScript/GTK3 prototype using GJS and GTK Layer Shell. The build strips TypeScript syntax with Node 24 and reuses EL-I tokens; it does not embed a browser. A Wayland compositor supporting layer-shell is required for the full-width bottom taskbar; `--preview` opens a regular GTK window instead.

Implemented: default wallpaper from the original README banner SVG via swaybg (fit, no crop), bottom taskbar with Start menu, pinned apps, open/focused indicators and clock, native EL AI / EL Engine offline foundation windows, live read-only system metrics via EL Runtime, settings tabs with session-only reduced-motion control, Sway workspace keyboard and horizontal swipe bindings. The Sway config is a development session only; no host installation or auto-start.

EL AI and EL Engine each save a separate endpoint under `$XDG_CONFIG_HOME/el-os/` (default `~/.config/el-os/`). Save a blank field to clear it. Both apps start offline and connect only on request. See [native intelligence connectivity](../docs/architecture/intelligence-connectivity.md) to run the authenticated local fixture and try streaming chat or view service status.

On Debian, install Node 24 separately and install the distro packages `gjs gir1.2-gtk-3.0 gir1.2-gtklayershell-0.1 gir1.2-soup-3.0 gir1.2-vte-2.91 glib-networking sway swaybg swaylock grim slurp librsvg2-common foot` (plus build-essential). Run `make all` and `npm run runtime` in a non-root session, then `bash scripts/run-desktop.sh` from a Sway terminal with a user D-Bus session. For preview, append `--preview`. See the development guide.

The monochrome opaque fallback is intentional: real backdrop blur, multi-output panel placement, overview, full window/workspace animations, touchpad physical testing, appearance preferences persistence, localization, and AI authentication are not implemented. GTK page transitions and button hover transitions are present. AGS/Astal and alternative blur-capable compositors remain evaluation tasks, not a completed comparison.

CI: `bash scripts/test-desktop.sh preview` (Xvfb) and `bash scripts/test-desktop.sh wayland` (headless Sway) open native windows and verify a live system snapshot. The preview command also exercises endpoint validation and storage in a temporary configuration directory.

## Keyboard and developer tools

Settings → Keyboard Shortcuts lists the shipped bindings and checks the active Sway configuration for duplicate bindings. Layout-dependent keycode, device-profile, and application conflicts still need to be checked on the target keyboard. Super+D switches the focused output to an empty workspace and returns to the previous windows. Alt+Tab and Alt+Shift+Tab cycle through windows, including windows on other workspaces. Super+Arrow uses Sway window geometry on the focused workspace, and Super+Down restores the previous geometry or tiling state. Windows Snap Assist suggestions, the Windows secure attention sequence, and system-wide undo are Windows-specific.

Super+L uses swaylock with the compositor's session lock and the installed user's PAM credentials. The live ISO uses an autologin identity and reports that lock is unavailable. Super+V is off by default. After opting in, use **Save current clipboard text** for each item you choose to keep. History stays in memory for the session and is cleared when disabled or locked. Super+Shift+S lets you select a region and saves a PNG in Pictures.

EL Terminal runs interactive Bash on a VTE pseudoterminal. Ctrl+C interrupts the foreground job and Ctrl+Shift+C/V copy and paste. Ctrl+Shift+T opens a tab, Ctrl+Shift+W closes a tab, and Ctrl+Shift+F focuses search. Adjust the font from **Text size** or use Ctrl+Plus, Ctrl+Minus and Ctrl+0. Terminal tabs and splits each run independent sessions. Git, SSH, Python, Node.js, npm, pnpm, and compiler tools run when installed on your PATH. Use the distribution package manager and each tool's documentation for installation.

EL Files has a **Developer actions** menu available by right-click or keyboard. Use **Open in EL Terminal** for a new terminal window or **Open terminal panel** for an embedded session in the selected folder. **Open project folder** opens a selected directory or the current folder for a selected file. Configure `VISUAL` or `EDITOR` in the desktop session. Files starts the configured editor with a PTY so console editors can remain interactive. Graphical editors can still open their own Wayland windows. The local file is passed as a separate absolute argument. Developer actions exclude symbolic links and special files. In the Files list, clipboard operations stay inside Files, ordinary copy supports regular files, undo covers the latest rename or move, and Delete asks before moving items to Trash. Mutations stay within the user's home and fail if a destination already exists.

The Files menu can start installed Codex and Claude binaries after confirmation in the chosen folder. Use each vendor's official installation and authentication instructions. EL Terminal starts the installed programs with the user's normal environment, including the vendor's standard trust and permission prompts.

- [OpenAI Codex CLI](https://learn.chatgpt.com/docs/codex/cli)
- [Claude Code setup](https://code.claude.com/docs/en/setup)
- [Google Cloud CLI installation](https://docs.cloud.google.com/sdk/docs/install-sdk) and [authentication](https://docs.cloud.google.com/sdk/docs/authenticate)

## Window management and displays

The Wayland taskbar reads the current Sway window tree and display inventory every 800 ms. Its application groups include windows on other workspaces and hidden scratchpad windows. Clicking a single running application focuses or minimizes its window. Groups containing multiple windows open a window picker. Right-click or use the keyboard context-menu key for pinning, window actions, workspace movement, and snap layouts. Pins and the selected taskbar display are stored in a private per-user configuration file. The launcher uses the visible GIO desktop application registry alongside EL applications and searches names and declared categories. Apps with no matching registry entry retain a window group and generic icon.

Super+Tab or a three-finger upward swipe opens the workspace overview. Create or switch to a named workspace, activate a window, or select its destination workspace. Sway removes empty workspaces after leaving them. Super+M minimizes to the scratchpad. Restore returns a minimized window to its earlier workspace when it still exists. Super+Arrow and the taskbar context menu provide half-screen, quadrant and work-area maximize layouts. Restore returns floating windows to their earlier geometry and tiled windows to the current tiling layout. Snap sizing is subject to client minimum sizes. Focus and grouping depend on the app ID, XWayland class and known EL window identity. Some applications use generic or nonmatching identities, and those remain visible as separate groups.

Settings → Displays lists connected outputs, reported modes, refresh rate, scale and logical coordinates. Select an active output, adjust the reported mode, scale and position, and apply. Overlapping display arrangements are rejected. Keep the change within 15 seconds or the previous settings are reapplied while the desktop process is alive. Closing Settings during a trial also requests rollback. Display mode and arrangement changes apply to the current compositor session. The taskbar display preference persists and falls back to a connected monitor when the preferred output is absent. Sway provides a single primary EL panel. Mirroring, display power changes and physical hardware behavior require further validation. A compositor exit or disconnected output can prevent rollback. XWayland clients are tracked when XWayland is available.

The original wallpaper uses swaybg's fit mode, and the X11 GTK preview uses the same banner. Real compositor blur and physical touchpad gesture acceptance remain open.

## Browser and system settings preview
EL Browser is a separate unprivileged GTK3/WebKitGTK 4.1 process with tabs, address/search, navigation, an ephemeral context, sandbox and TLS failure policy; no Runtime bridge, downloads, persistent history, permission grants or AI integration. Start or Browser taskbar opens it. Settings offers Network, Bluetooth, Sound, Power and Hardware pages reading real fixed system commands; explicit radio, scan and audio actions are handled by Linux services, with denial/error states. Wi-Fi connection uses nmtui, pairing uses Blueman and advanced sound uses pavucontrol; no credentials in argv, no sudo or authorization bypass. CI adds an offline real WebKit JavaScript/title fixture in the actual guest and checks virtio GPU driver binding. Physical radios/audio/other hardware remain unverified.

The guest acceptance gate also requires successful actual NetworkManager status/device queries and kernel/PCI inventory rendered into the Settings text buffer. Missing Wi-Fi, Bluetooth and audio devices are valid reported states, not a hardware pass. Tests never toggle radios or audio automatically.

PR #10 regression fixes: WebKit smoke waits for its documented FINISHED signal, tracks failed loads separately and still requires JavaScript title mutation, a mapped view and URI policy checks. Guest GPU verification follows the virtio bus function-driver binding instead of confusing the PCI transport (virtio-pci) with virtio_gpu. All original guest proof markers remain mandatory. See https://webkitgtk.org/reference/webkit2gtk/stable/signal.WebView.load-changed.html.

## Live performance monitor

System Monitor retains the existing typed Runtime snapshot and adds read-only aggregate CPU utilization sampled from `/proc/stat` every two seconds while its view is open. It computes the delta between samples, excludes idle and I/O wait, and does not double-count guest counters. It distinguishes sampling from unavailable data and resets the baseline on counter regressions. Memory shows estimated used and available memory from `/proc/meminfo` (`MemTotal - MemAvailable`), not free RAM or cgroup-specific memory. No commands, privileges, history, or telemetry are added. CPU per-process and GPU utilization are not implemented. The pure parser and native GTK view have separate tests; the native view and the packaged payload require Linux CI verification.

### Terminal tools in new amd64 images

Press Super+Enter or use EL Files → Open in EL Terminal. The **Tools** menu opens a confirmed, independent tab in the current directory. One-shot commands leave their results visible. The embedded panel uses the same menu. Only open trusted project directories.

| Command | Purpose |
| --- | --- |
| `elai doctor` | Offline check for Codex, GitHub CLI, Git and tmux, with nonzero exit if missing |
| `elai` | EL.ai chat preview with account email/password and streamed replies |
| `elai agent` | Read-only assistant. It can ask for system details, presence of tools or names of known build markers. Preview each report and type y to share. Up to three chat requests per turn. |
| `codex` or `elai codex` | Start Codex using its own authentication and permission prompts |
| `gh auth login` | Sign in to GitHub CLI. Check credential storage before signing in on a shared computer. |
| `git status`, `tmux` | Inspect a repository or open a terminal multiplexer |

EL.ai commands include /new, /exit, /system, /tools and /project. This CLI sends prompts and approved diagnostics to https://elsai.space, subject to account history, model availability and usage limits. It uses the existing web contract, which may change. Email login only. Cookies stay in process memory. Exit closes the local client without revoking the remote session. No file contents, arbitrary commands or model-provided arguments are accepted by diagnostic probes. The separate Codex and GitHub programs can access files, credentials and network as the user. Keep their normal confirmation controls. Avoid entering secrets on an untrusted live image. Live changes may disappear on reboot.

The desktop EL AI and EL Engine clients retain their separate connectivity policies. Installing a new runtime payload alone does not provision these image dependencies on an old installation.
