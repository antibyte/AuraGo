package audit

import (
	"fmt"
	"strings"
	"testing"
)

func TestUpdaterGitMaintenanceCannotInheritLock(t *testing.T) {
	fetch := updateScriptSpan(t, "git_fetch_origin_main() {", "\nstat_owner() {")
	merge := updateScriptSpan(t, "refresh_git_relationship() {", "\nprepare_untracked_merge_collisions() {")
	out, err := runUpdateScript(t, fetch+merge+`
DIR=fixture
FORCE_RESET=false
info() { :; }
ok() { :; }
git() {
    case " $* " in
        *" rev-list "*) echo "0 1" ;;
        *" fetch "*|*" merge "*)
            if { : >&9; } 2>/dev/null; then exit 19; fi
            echo isolated ;;
        *) exit 20 ;;
    esac
}
exec 9>/dev/null
git_fetch_origin_main
integrate_origin_main origin/main
merge_source_commits "$DIR" origin/main
: >&9
`)
	if err != nil || strings.Count(out, "isolated") != 3 {
		t.Fatalf("fetch and both merges must close fd 9 only in Git: %v\n%s", err, out)
	}
}

func TestUpdaterGitPreflightBeforeShutdown(t *testing.T) {
	update := readRepoFile(t, "update.sh")
	fetch := strings.Index(update, "if ! git_fetch_origin_main; then")
	preview := strings.Index(update, "\n        preflight_source_merge\n")
	shutdown := strings.Index(update, `section "Stopping running instances"`)
	if fetch < 0 || preview <= fetch || shutdown <= preview {
		t.Fatal("the source merge preview must run after the fetch and before shutdown")
	}

	helpers := updateScriptSpan(t, "require_clean_source_checkout() {", "\nrestore_untracked_merge_collisions_after_failure() {")
	checkSource := updateScriptSpan(t, `    reviewed_refs="$(git -C "$DIR" rev-parse`, `    confirm "Proceed with update?"`)
	checkBeforeStop := updateScriptSpan(t, "if ! $BINARY_ONLY; then\n    source_checkout_still_reviewed", "\nsection \"Stopping running instances\"")

	for _, test := range []struct {
		name, probeMode, untracked, wantError                      string
		conflict, fastForward, forceReset, changeOrigin, wantProbe bool
	}{
		{name: "clean divergence", wantProbe: true},
		{name: "content conflict", conflict: true, wantProbe: true, wantError: "Git merge conflicts"},
		{name: "older Git clean merge", probeMode: "legacy", wantProbe: true},
		{name: "older Git content conflict", probeMode: "legacy", conflict: true, wantProbe: true, wantError: "Git merge conflicts"},
		{name: "Git preview error", probeMode: "error", wantProbe: true, wantError: "Could not verify the source merge"},
		{name: "explicit force reset", conflict: true, forceReset: true},
		{name: "fast-forward with differing untracked file", fastForward: true, untracked: "custom", wantError: "incoming update"},
		{name: "fast-forward with identical untracked file", fastForward: true, untracked: "upstream"},
		{name: "origin changes after preview", wantProbe: true, changeOrigin: true, wantError: "changed during update preparation"},
	} {
		t.Run(test.name, func(t *testing.T) {
			flags := fmt.Sprintf("probe_mode='%s'\nuntracked='%s'\nconflict=%t\nfast_forward=%t\nFORCE_RESET=%t\nchange_origin=%t\n",
				test.probeMode, test.untracked, test.conflict, test.fastForward, test.forceReset, test.changeOrigin)
			output, err := runUpdateScript(t, flags+gitPreflightFixture+helpers+checkSource+`
if $change_origin; then git update-ref refs/remotes/origin/main "$base"; fi
`+checkBeforeStop+"\nprintf 'SHUTDOWN\\n'\n")
			if (err != nil) != (test.wantError != "") || strings.Contains(output, "SHUTDOWN") != (test.wantError == "") {
				t.Fatalf("unexpected shutdown decision: err=%v\n%s", err, output)
			}
			if test.wantError != "" && (!strings.Contains(output, test.wantError) || !strings.Contains(output, "AuraGo was not stopped")) {
				t.Fatalf("missing reason and service status in preflight output:\n%s", output)
			}
			if test.conflict && !test.forceReset && !strings.Contains(output, "shared.txt") {
				t.Fatalf("preflight did not report the conflicted file:\n%s", output)
			}
			if strings.Contains(output, "PROBED") != test.wantProbe || !strings.Contains(output, "CHECKOUT_PRESERVED") {
				t.Fatalf("unexpected Git probe or checkout state:\n%s", output)
			}
		})
	}
}

const gitPreflightFixture = `
root="$(mktemp -d)"
trap 'rm -rf -- "$root"' EXIT
DIR="$root/install with spaces"
UPDATE_WORK="$root/work"
mkdir -p "$DIR" "$UPDATE_WORK"
cd "$DIR"
git init -q -b local
git config core.autocrlf false
git config user.name 'Updater Fixture'
git config user.email 'fixture@example.invalid'
printf 'base\n' > shared.txt
git add shared.txt
git commit -qm base
base="$(git rev-parse HEAD)"
if ! $fast_forward; then
    printf 'local\n' > shared.txt
    git commit -qam 'local rollout'
fi
git checkout -qb incoming "$base"
if $conflict; then
    printf 'upstream\n' > shared.txt
else
    printf 'upstream\n' > incoming.txt
    git add incoming.txt
fi
git commit -qam 'upstream update'
git update-ref refs/remotes/origin/main HEAD
git checkout -q local
if [ -n "$untracked" ]; then printf '%s\n' "$untracked" > incoming.txt; fi
original_head="$(git rev-parse HEAD)"
if [ "$probe_mode" = legacy ]; then
    export GIT_DIR="$(git rev-parse --absolute-git-dir)" GIT_WORK_TREE="$DIR"
    export GIT_INDEX_FILE="$GIT_DIR/index"
fi

verify_checkout() {
    local rc=$?
    if [ "$(git rev-parse HEAD)" = "$original_head" ] &&
       [ -z "$(git status --porcelain --untracked-files=no)" ] &&
       ! git rev-parse -q --verify MERGE_HEAD >/dev/null &&
       { [ -z "$untracked" ] || [ "$(cat incoming.txt)" = "$untracked" ]; }; then
        printf 'CHECKOUT_PRESERVED\n'
    else
        rc=96
    fi
    cd "$root/.."
    rm -rf -- "$root"
    exit "$rc"
}
trap verify_checkout EXIT

exec 3>&1
git() {
    if [ "${3:-}" = merge-tree ] && [ "${4:-}" = --write-tree ]; then
        printf 'PROBED\n' >&3
        case "$probe_mode" in
            legacy) return 129 ;;
            error) printf 'fixture Git error\n' >&2; return 128 ;;
        esac
    fi
    command git "$@"
}
BINARY_ONLY=false
GIT_UP_TO_DATE=false
REBUILD=true
DIM=
NC=
die() { printf '%s\n' "$*" >&2; exit 77; }
info() { :; }
ok() { :; }
subsection() { :; }
warn() { printf '%s\n' "$*" >&2; }
`
