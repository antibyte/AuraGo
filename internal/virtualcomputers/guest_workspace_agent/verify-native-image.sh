#!/bin/bash
# Before activation, boot a disposable copy of the candidate with no network.
set -euo pipefail
image=$1
work=$(mktemp -d /tmp/aurago-native-verify.XXXXXX)
probe_pid=
cleanup() {
  if [ -n "$probe_pid" ]; then
    kill "$probe_pid" 2>/dev/null || true
    wait "$probe_pid" 2>/dev/null || true
  fi
  rm -rf "$work"
}
trap cleanup EXIT
cp --reflink=auto --sparse=always "$image" "$work/rootfs.ext4"
cat > "$work/config.json" <<EOF
{"boot-source":{"kernel_image_path":"/opt/boring/kernel/vmlinux","boot_args":"console=ttyS0 reboot=k panic=1 pci=off root=/dev/vda rw init=/sbin/boring-init aurago.native_smoke=1"},"drives":[{"drive_id":"rootfs","path_on_host":"$work/rootfs.ext4","is_root_device":true,"is_read_only":false}],"machine-config":{"vcpu_count":2,"mem_size_mib":1024}}
EOF
serial="$work/serial.log"
: > "$serial"
probe_passed() {
  # Read the full log so an early match cannot trigger SIGPIPE under pipefail.
  tr -d '\r' < "$serial" | grep -Fx AURAGO_NATIVE_DESKTOP_OK >/dev/null
}
# Keep the installer script off the guest console. A successful guest power-off
# can leave the VMM running, so the success marker also ends the disposable run.
timeout --kill-after=5s 75s /opt/boring/bin/firecracker --no-api --config-file "$work/config.json" </dev/null > "$serial" 2>&1 &
probe_pid=$!
while kill -0 "$probe_pid" 2>/dev/null; do
  if probe_passed; then
    exit 0
  fi
  sleep 1
done
status=0
wait "$probe_pid" || status=$?
probe_pid=
if [ "$status" -le 1 ] && probe_passed; then
  exit 0
fi
tail -n 30 "$serial" >&2
printf 'Native desktop candidate failed its isolated guest test (Firecracker exit %s)\n' "$status" >&2
exit 1
