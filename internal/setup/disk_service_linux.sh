# Embedded in the native Linux setup CLI. stdin contains the verified executable.
set -euo pipefail
umask 077
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
exe=$1 config=$2 owner=$3 digest=$4 managed=$5 mode=$6
name=aurago-disk-service
unit=/etc/systemd/system/$name.service
dropdir=/etc/systemd/system/aurago.service.d
drop=$dropdir/aurago-disks.conf
policy=/etc/$name
state=/var/lib/$name
bin=/usr/local/libexec/$name
mount=/mnt/aurago
fail() { echo "Disk Management: $*" >&2; exit 1; }
[[ $EUID == 0 && -d /run/systemd/system && -x /usr/bin/lsblk ]] || fail "Requires root, systemd and lsblk."
[[ $owner =~ ^[a-f0-9]{64}$ && $digest =~ ^[a-f0-9]{64}$ ]] || exit 1
exec 8>/run/aurago-disk-setup.lock
flock -n 8 || fail "Another installer is running."
root=$(dirname -- "$config")
uid=${SUDO_UID:-0}
has_core=false
if systemctl cat aurago.service >/dev/null 2>&1; then
    has_core=true
    work=$(systemctl show -p WorkingDirectory --value aurago.service)
    [[ "$root" -ef "$work" ]] || fail "The AuraGo service belongs to another installation."
    account=$(systemctl show -p User --value aurago.service)
    uid=$(id -u "${account:-root}")
fi
[[ "$uid" =~ ^[0-9]+$ ]] || fail "Unknown AuraGo service account."
[[ "$uid" != 0 || "${SUDO_UID:-0}" == 0 ]] || fail "Run setup as the actual root service operator."
safe_dir() {
    [[ -d $1 && ! -L $1 && $(stat -c %u "$1") == 0 ]] || fail "Unsafe directory: $1"
    (( (8#$(stat -c %a "$1") & 0022) == 0 )) || fail "Writable host directory: $1"
}
for p in /usr /usr/local /etc/systemd/system /mnt /var/lib; do safe_dir "$p"; done
if [[ -e "$dropdir" || -L "$dropdir" ]]; then safe_dir "$dropdir"; fi
if [[ "$managed" == true ]]; then
    [[ -f $unit && ! -L $unit && $(head -n1 "$unit") == "# AuraGo disk management $owner" ]] || fail "Unmanaged service."
    safe_dir "$policy"
    safe_dir "$state"
    [[ -f $policy/config.json && -f $bin && ! -L $bin ]] || fail "Incomplete service. Check the existing installation."
    systemctl is-active --quiet "$name" || [[ $mode == enable ]] || fail "Service stopped by operator. Use --disk-management to restart it."
else
    [[ $mode != maintain ]] || fail "Missing administrator consent."
    if systemctl cat "$name.service" >/dev/null 2>&1; then fail "Existing service left unchanged."; fi
    for p in "$unit" "$drop" "$policy" "$state" "$bin" "$mount"; do
        [[ ! -e $p && ! -L $p ]] || fail "Existing $p left unchanged."
    done
fi
# Only the service account touches the Vault and user-owned YAML.
client() {
    local key=/dev/null
    if "$has_core" && [[ -f /etc/aurago/master.key ]] && systemctl cat aurago.service | grep -Fx 'EnvironmentFile=/etc/aurago/master.key' >/dev/null; then
        key=/etc/aurago/master.key
    fi
    setpriv --reuid="$uid" --regid="$(id -g "$uid")" --init-groups --reset-env \
        "$exe" --disk-client "$1" --config "$config" 8>&- < "$key"
}
if [[ ! -e /usr/local/libexec ]]; then mkdir -m 0755 /usr/local/libexec; fi
safe_dir /usr/local/libexec
stage=$(mktemp -d /usr/local/libexec/.aurago-disk.XXXXXXXX)
changed=false
created=false
cleanup() {
    local rc=$?
    trap - EXIT
    set +e
    if (( rc != 0 )); then
        if "$changed"; then
            systemctl stop "$name"
            if "$managed"; then
                mv -f "$stage/previous" "$bin" || fail "Restore the previous executable from $stage."
                systemctl reset-failed "$name"
                systemctl start "$name" || fail "Previous executable restored. Check $name.service."
            else
                systemctl disable "$name"
                rm -f -- "$unit" "$bin"
                if "$has_core"; then rm -f -- "$drop"; fi
                systemctl daemon-reload
            fi
        fi
        if "$created"; then
            rm -f -- "$policy/config.json"
            rmdir -- "$state" "$policy" "$mount" 2>/dev/null || true
        fi
    fi
    rm -f -- "$stage/new" "$stage/previous"
    rmdir -- "$stage"
    exit "$rc"
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM
cat > "$stage/new"
printf '%s  %s\n' "$digest" "$stage/new" | sha256sum --check --status || fail "Staged executable failed verification."
chmod 0755 "$stage/new"
if "$managed"; then
    if ! cmp -s "$stage/new" "$bin"; then
        ln "$bin" "$stage/previous"
        changed=true
        mv -f "$stage/new" "$bin"
        systemctl restart "$name"
    elif [[ $mode == enable ]]; then
        systemctl start "$name"
    fi
    client check
else
    mkdir -m 0700 "$policy"
    created=true
    mkdir -m 0700 "$state"
    mkdir -m 0755 "$mount"
    client prepare | "$stage/new" --setup-policy "$uid" --config "$config" > "$policy/config.json"
    changed=true
    mv "$stage/new" "$bin"
    cat > "$unit" <<EOF
# AuraGo disk management $owner
[Unit]
Description=AuraGo Desktop disk service
Before=aurago.service

[Service]
ExecStart=$bin --config $policy/config.json --state $state/mounts.json
RuntimeDirectory=$name
RuntimeDirectoryMode=0755
NoNewPrivileges=true
UMask=0077
Restart=on-failure

[Install]
WantedBy=multi-user.target
EOF
    chmod 0644 "$unit"
    if "$has_core"; then
        if [[ ! -d "$dropdir" ]]; then mkdir -m 0755 "$dropdir"; fi
        printf '[Service]\nReadWritePaths=%s\n' "$mount" > "$drop"
        chmod 0644 "$drop"
    fi
    if command -v systemd-analyze >/dev/null; then systemd-analyze verify "$unit"; fi
    systemctl daemon-reload
    systemctl enable --now "$name"
    client activate
fi
