# EL-OS live session; tty1 only. Other consoles remain available.
if [ "$(id -u)" -ne 0 ] && [ "$(tty 2>/dev/null || true)" = /dev/tty1 ] && [ -z "${WAYLAND_DISPLAY:-}" ] && [ -z "${EL_OS_NO_DESKTOP:-}" ]; then
    echo "EL-OS Genesis — launching native desktop"
    dbus-run-session -- /usr/local/bin/el-session || echo "Desktop exited; console remains available."
fi
