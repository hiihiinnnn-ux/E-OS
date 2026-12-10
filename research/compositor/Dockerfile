FROM debian:13-slim
RUN printf '#!/bin/sh\nexit 101\n' > /usr/sbin/policy-rc.d \
    && chmod 755 /usr/sbin/policy-rc.d \
    && apt-get update \
    && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
      linux-image-amd64 initramfs-tools systemd-sysv e2fsprogs sway wayfire seatd dbus-daemon grim \
      gjs gir1.2-gtk-3.0 gir1.2-gtklayershell-0.1 libgl1-mesa-dri libegl-mesa0 \
      fonts-dejavu-core \
    && apt-get clean \
    && useradd --create-home --groups video el-lab \
    && dpkg-query -W sway wayfire seatd gjs gir1.2-gtklayershell-0.1 libgl1-mesa-dri > /lab-packages.tsv
COPY guest-init.sh evaluate.sh probe.js frame-samples.js /opt/el-lab/
RUN chmod 755 /opt/el-lab/guest-init.sh /opt/el-lab/evaluate.sh
