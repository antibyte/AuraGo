package audit

import (
	"fmt"
	"strings"
	"testing"
)

func TestUpdaterGoPreflight(t *testing.T) {
	script := readRepoFile(t, "update.sh")
	check := updateScriptSpan(t, "# Resolve Go in the target module", "# Release preflight for source checkouts without Go.")
	confirm := strings.Index(script, `confirm "Proceed with update?"`)
	shutdown := strings.Index(script, `section "Stopping running instances"`)
	if pos := strings.Index(script, check); confirm < 0 || pos < confirm || pos >= shutdown {
		t.Fatal("prepare the reviewed Go dependencies after confirmation and before shutdown")
	}

	helpers := updateScriptSpan(t, "require_clean_source_checkout() {", "\nrestore_untracked_merge_collisions_after_failure() {")
	review := updateScriptSpan(t, `    reviewed_refs="$(git -C "$DIR" rev-parse`, `    confirm "Proceed with update?"`)
	// Local deployment changes and upstream changes both matter. The old
	// checkout, origin/main and their merged tree all have different metadata.
	fixture := strings.NewReplacer(
		"git add shared.txt", `mkdir -p third_party/go-smb2
printf 'go 1.27.4\n' > go.mod
echo base > go.sum
echo replacement > third_party/go-smb2/go.mod
git add shared.txt go.mod go.sum third_party`,
		"git commit -qam 'local rollout'", "echo local > go.sum\ngit commit -qam 'local rollout'",
		"git commit -qam 'upstream update'", "echo 'go 1.27.5' > go.mod\ngit commit -qam 'upstream update'",
	).Replace(gitPreflightFixture)
	for _, tc := range []struct {
		name, probe, fail, wantError string
		fast, reset, rebuild, noGo   bool
	}{
		{name: "fast forward", fast: true},
		{name: "divergent merge"},
		{name: "legacy Git", probe: "legacy"},
		{name: "explicit reset", reset: true},
		{name: "local rebuild", rebuild: true},
		{name: "no Go installed", noGo: true},
		{name: "toolchain DNS outage", fail: "env", wantError: "toolchain unavailable"},
		{name: "module proxy outage", fail: "mod", wantError: "dependencies unavailable"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			flags := fmt.Sprintf("probe_mode='%s'\nuntracked=''\nconflict=false\nfast_forward=%t\nFORCE_RESET=%t\nrebuild=%t\nGO_FOUND=%t\nfail='%s'\n", tc.probe, tc.fast, tc.reset, tc.rebuild, !tc.noGo, tc.fail)
			output, err := runUpdateScript(t, flags+fixture+helpers+`
if $rebuild; then git update-ref refs/remotes/origin/main "$base"; fi
expected=1.27.5
if $rebuild; then expected=1.27.4; fi
sum=local
if $fast_forward || $FORCE_RESET; then sum=base; fi
tui_run() { shift; "$@"; }
go() {
    echo "called $*" >> "$root/calls"
    [ "$PWD" = "$UPDATE_WORK/go-preflight" ] && [ "$GOWORK" = off ] || return 88
    [ "$(cat go.mod)" = "go $expected" ] && [ "$(cat go.sum)" = "$sum" ] || return 89
    [ "$(cat third_party/go-smb2/go.mod)" = replacement ] || return 90
    [ "$1" != "$fail" ] || { echo "lookup proxy.golang.org: server misbehaving" >&2; return 1; }
    case "$*" in
        'env GOVERSION') echo "go$expected" ;;
        'mod download') echo scratch > go.sum ;;
        *) return 91 ;;
    esac
}
`+review+check+`
if $GO_FOUND; then
    [ "$GO_VERSION" = "$expected" ] && [ "$(cat "$root/calls")" = $'called env GOVERSION\ncalled mod download' ] || exit 92
else
    [ ! -e "$root/calls" ] || exit 93
fi
echo SHUTDOWN
`)
			failed := tc.wantError != ""
			if (err != nil) != failed || strings.Contains(output, "SHUTDOWN") == failed || !strings.Contains(output, "CHECKOUT_PRESERVED") {
				t.Fatalf("unexpected updater outcome: %v\n%s", err, output)
			}
			if failed && (!strings.Contains(output, tc.wantError) || !strings.Contains(output, "AuraGo was not stopped") || !strings.Contains(output, "lookup proxy.golang.org")) {
				t.Fatalf("missing cause or service status:\n%s", output)
			}
		})
	}
}
