# Dependency-complete disposable lab, not a release base image.
FROM debian:trixie
COPY previous.deb /tmp/previous.deb
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends /tmp/previous.deb xvfb xauth dbus-x11 && dpkg --remove el-os-desktop && rm /tmp/previous.deb && rm -rf /var/lib/apt/lists/*
