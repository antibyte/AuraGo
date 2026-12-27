package audit

import (
	"strings"
	"testing"
)

func TestDiskSetupBuildPins(t *testing.T) {
	for _, path := range []string{"scripts/make_release.ps1", "scripts/make_release.bat", "scripts/make_deploy.sh"} {
		source := readRepoFile(t, path)
		requireInOrder(t, path, source, "./cmd/aurago-disk-service/", "aurago/internal/setup.diskServicePins=", "./cmd/aurago/")
	}
	for _, path := range []string{"install.sh", "update.sh"} {
		requireInOrder(t, path, readRepoFile(t, path), `bash scripts/build-disk-service.sh "$GOARCH"`, `ASSET_LDFLAGS+=" $disk_pin"`, `-ldflags="-s -w $ASSET_LDFLAGS"`)
	}
	requireInOrder(t, "update.sh", readRepoFile(t, "update.sh"), "UPDATE_RECOVERY=off   # update settled", "update_manifest confirmed", "apply_disk_setup updated")
}

func TestDiskSetupUpdater(t *testing.T) {
	bash, ok := findBash()
	if !ok {
		t.Skip("requires Bash")
	}
	update := readRepoFile(t, "update.sh")
	helpers := shellSection(t, update, "wait_for_core_ready() {", "\n# Select the build path")
	helpers = strings.ReplaceAll(helpers, "/etc/systemd/system/aurago-disk-service.service", `"$DIR/unit"`)
	script := `set -euo pipefail
DIR=$(mktemp -d)
trap 'rm -f -- "$DIR/bin/aurago_linux" "$DIR/unit" "$DIR/log"; rmdir "$DIR/bin" "$DIR"' EXIT
mkdir "$DIR/bin"
export DIR
cat > "$DIR/bin/aurago_linux" <<'END'
#!/bin/bash
[[ $1 == --config && $2 == "$DIR/config.yaml" ]] || exit 2
echo "$3 ${5:-}" >> "$DIR/log"
if [[ $3 == --disk-setup=enable ]]; then touch "$DIR/unit"; fi
[[ -z ${FAILURE:-} ]]
END
chmod +x "$DIR/bin/aurago_linux"
has_interactive_tty() { return 0; }
warn() { :; }
ok() { :; }
info() { :; }
die() { exit 20; }
systemctl() { if [[ $1 == restart ]]; then echo restart >> "$DIR/log"; fi; }
SUDO=
DISK_SETUP=
AUTO_YES=true
NO_RESTART=false
STARTUP_TIMEOUT_SECONDS=450
` + helpers + `
apply_disk_setup current
apply_disk_setup updated
[[ ! -e "$DIR/log" ]]
AUTO_YES=false
apply_disk_setup current
grep -q -- '--disk-setup=ask' "$DIR/log"
DISK_SETUP=enable
NO_RESTART=true
apply_disk_setup updated
[[ ! -e "$DIR/unit" ]]
NO_RESTART=false
apply_disk_setup current
[[ -f "$DIR/unit" ]]
grep -q -- '--healthcheck 450s' "$DIR/log"
DISK_SETUP=
AUTO_YES=true
apply_disk_setup updated
apply_disk_setup current
[[ $(grep -c -- '--disk-setup=maintain' "$DIR/log") == 1 ]]
[[ $(grep -c '^restart' "$DIR/log") == 1 ]]
FAILURE=1 apply_disk_setup updated
DISK_SETUP=enable
if FAILURE=1 apply_disk_setup current; then exit 31; fi
`
	if out, err := runBashScript(t, bash, script); err != nil {
		t.Fatalf("disk setup selection: %v\n%s", err, out)
	}
}
