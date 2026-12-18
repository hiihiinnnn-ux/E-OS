#!/bin/bash
# Only inside a disposable Debian build container or VM.
set -euo pipefail
[[ $(id -u) == 0 && -f /etc/debian_version ]] || { echo "Requires disposable Debian root build environment"; exit 1; }
[[ -d /input/payload && -d /output && -f /input/live/package-list.txt ]]
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y --no-install-recommends live-build debootstrap ca-certificates debian-archive-keyring xorriso squashfs-tools grub-pc-bin grub-efi-amd64-bin isolinux syslinux-common dosfstools mtools python3
work=$(mktemp -d /tmp/el-live.XXXXXX)
cd "$work"
installer=none
installer_gui=false
case "${EL_OS_INSTALLER:-0}" in
  0) ;;
  1) [[ "${EL_OS_SMOKE:-0}" == 0 ]] || { echo "Installer profile requires normal live boot" >&2; exit 1; }; installer=live; installer_gui=true ;;
  *) echo "Invalid installer profile" >&2; exit 2 ;;
esac
args="boot=live components username=el hostname=el-os console=tty0 console=ttyS0,115200n8"
if [[ "${EL_OS_SMOKE:-0}" == 1 ]]; then args+=" el-os.smoke=1"; fi
lb config --mode debian --distribution trixie --architectures amd64 \
  --binary-images iso-hybrid --bootloaders "syslinux grub-efi" \
  --debian-installer "$installer" --debian-installer-gui "$installer_gui" --uefi-secure-boot disable --archive-areas 'main non-free-firmware' \
  --mirror-bootstrap http://deb.debian.org/debian \
  --mirror-chroot http://deb.debian.org/debian \
  --mirror-binary http://deb.debian.org/debian \
  --bootappend-live "$args" --iso-application "EL-OS Genesis" --iso-volume "EL_OS_GENESIS" \
  --apt-recommends false --source false
mkdir -p config/package-lists config/includes.chroot/opt/el-os
cp /input/live/package-list.txt config/package-lists/el-os.list.chroot
cp -a /input/live/overlay/. config/includes.chroot/
cp -a /input/payload/. config/includes.chroot/opt/el-os/
chmod 0755 config/includes.chroot/usr/local/bin/el-* config/includes.chroot/usr/local/bin/elctl
chmod 0755 config/includes.chroot/opt/el-os/build/el config/includes.chroot/usr/local/bin/elai
# Keep the vendor package layout intact, outside the EL runtime update directory.
cp -a /input/codex config/includes.chroot/opt/codex
chown -R 0:0 config/includes.chroot/opt/codex config/includes.chroot/usr/local/bin/elai
chmod -R a+rX,go-w config/includes.chroot/opt/codex
ln -s /opt/codex/bin/codex config/includes.chroot/usr/local/bin/codex
mkdir -p config/includes.chroot/etc/systemd/system/multi-user.target.wants
ln -s ../el-bootcheck.service config/includes.chroot/etc/systemd/system/multi-user.target.wants/el-bootcheck.service
ln -s ../el-desktop-check.service config/includes.chroot/etc/systemd/system/multi-user.target.wants/el-desktop-check.service
ln -s ../el-preview-check.service config/includes.chroot/etc/systemd/system/multi-user.target.wants/el-preview-check.service
# Configure unattended BIOS boot inside the disposable builder.
template=/usr/share/live/build/bootloaders/isolinux/isolinux.cfg
test -f "$template"
awk 'BEGIN {print "serial 0 115200"; print "timeout 50"; print "totaltimeout 100"}
     tolower($1) != "timeout" && tolower($1) != "totaltimeout" && tolower($1) != "serial" {print}' "$template" > "$template.el"
mv "$template.el" "$template"
# live-build uses the shared grub-pc template for its EFI configuration.
# Preserve generated live menu entries while ensuring unattended startup.
grub_template=/usr/share/live/build/bootloaders/grub-pc/grub.cfg
test -f "$grub_template"
printf '\nset default=0\nset timeout_style=menu\nset timeout=5\n' >> "$grub_template"
lb build
mapfile -t images < <(find . -maxdepth 1 -type f -name '*.iso')
[[ ${#images[@]} == 1 ]]
# Inspect the actual generated ISO and retain boot configuration evidence.
xorriso -osirrox on -indev "${images[0]}" -extract /isolinux /tmp/el-isolinux
xorriso -osirrox on -indev "${images[0]}" -extract /boot/grub/grub.cfg /tmp/el-grub.cfg
{
  xorriso -indev "${images[0]}" -report_el_torito plain
  for cfg in /tmp/el-isolinux/*.cfg; do
    printf '\n--- %s ---\n' "$(basename "$cfg")"
    cat "$cfg"
  done
  printf '\n--- GRUB ---\n'
  cat /tmp/el-grub.cfg
} > /output/boot-config.log 2>&1
grep -Eiq '^timeout[[:space:]]+50[[:space:]]*$' /tmp/el-isolinux/isolinux.cfg
grep -Eiq '^totaltimeout[[:space:]]+100[[:space:]]*$' /tmp/el-isolinux/isolinux.cfg
grep -Eq '^set timeout=5[[:space:]]*$' /tmp/el-grub.cfg
if [[ "${EL_OS_SMOKE:-0}" == 1 ]]; then
  grep -Eq 'el-os\.smoke=1' /tmp/el-grub.cfg
  grep -Eq 'el-os\.smoke=1' /tmp/el-isolinux/*.cfg
  grep -Eq 'console=ttyS0,115200n8' /tmp/el-isolinux/*.cfg
else
  if grep -Eq 'el-os\.smoke=1' /tmp/el-grub.cfg /tmp/el-isolinux/*.cfg; then
    echo "Smoke flag unexpectedly present in normal image" >&2; exit 1
  fi
fi
if [[ "$installer" == live ]]; then
  xorriso -osirrox on -indev "${images[0]}" -extract /install/gtk/initrd.gz "$work/installer-gtk.initrd.gz"
  gzip -t "$work/installer-gtk.initrd.gz"
  # xorriso has its own find syntax, not GNU find's -print option.
  if ! xorriso -indev "${images[0]}" -find /install -type f -exec echo -- > /output/installer-files.log 2>&1; then
    cat /output/installer-files.log >&2
    exit 1
  fi
  # Extract the actual graphical kernel as well as its initrd; reject missing/empty files.
  xorriso -osirrox on -indev "${images[0]}" -extract /install/gtk/vmlinuz "$work/installer-gtk.vmlinuz"
  test -s "$work/installer-gtk.vmlinuz"
  test -s "$work/installer-gtk.initrd.gz"
  sha256sum "$work/installer-gtk.vmlinuz" "$work/installer-gtk.initrd.gz" >> /output/installer-files.log
  grep -Ei '/?install/gtk/vmlinuz' /tmp/el-isolinux/*.cfg | tee -a /output/installer-files.log
  grep -Ei '/?install/gtk/initrd.gz' /tmp/el-isolinux/*.cfg | tee -a /output/installer-files.log
  xorriso -osirrox on -indev "${images[0]}" -extract /boot/grub /tmp/el-grub-full
  grep -REi '/?install/gtk/vmlinuz' /tmp/el-grub-full --include='*.cfg' | tee -a /output/installer-files.log
  grep -REi '/?install/gtk/initrd.gz' /tmp/el-grub-full --include='*.cfg' | tee -a /output/installer-files.log
  echo "Verified graphical installer assets and menu configuration" >> /output/installer-files.log
fi
cp "${images[0]}" /output/EL-OS-Genesis-amd64.iso
if [[ -f live-image-amd64.packages ]]; then cp live-image-amd64.packages /output/packages.txt
else chroot chroot dpkg-query -W > /output/packages.txt; fi
# live-config skips account creation without this recommended package.
# Check the actual built guest manifest, not just the requested package list.
grep -Eq '^user-setup([[:space:]]|:amd64[[:space:]])' /output/packages.txt || {
  echo "Required live-user provisioning package missing from ISO" >&2
  exit 1
}
# Verify installed inventory includes every explicit desktop/hardware dependency.
for package in git gh tmux python3 openssh-client ripgrep ncurses-term less gir1.2-webkit2-4.1 network-manager bluez pipewire wireplumber pciutils firmware-iwlwifi firmware-realtek firmware-amd-graphics firmware-nvidia-graphics; do
  awk -v p="$package" '$1==p || $1==p":amd64" {found=1} END {exit !found}' /output/packages.txt || { echo "Missing guest package: $package" >&2; exit 1; }
done
# Review material is generated from the actual image's installed package DB.
# This is inventory, not a determination of redistribution compliance.
if [[ "${EL_OS_SMOKE:-0}" != 1 ]]; then
  xorriso -osirrox on -indev "${images[0]}" -extract /live/filesystem.squashfs "$work/preview-root.squashfs"
  unsquashfs -no-progress -d "$work/review-root" "$work/preview-root.squashfs" var/lib/dpkg/status usr/share/doc
  dpkg-query --admindir="$work/review-root/var/lib/dpkg" -W -f='${binary:Package}\t${Version}\t${Architecture}\t${source:Package}\t${source:Version}\n' > /output/package-source-inventory.tsv
  # Report which package notices exist; resolve paths only inside extracted root.
  python3 /input/live/review-inventory.py "$work/review-root" /output/package-source-inventory.tsv /output
fi
cd /output
sha256sum EL-OS-Genesis-amd64.iso > SHA256SUMS
chmod 0644 EL-OS-Genesis-amd64.iso SHA256SUMS packages.txt
