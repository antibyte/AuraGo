package desktopbackup

import (
	"archive/zip"
	"bytes"
	"context"
	"errors"
	"io"
	"maps"
	"os"
	"os/exec"
	"path"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"testing"
)

func put(t *testing.T, root, rel, content string) {
	t.Helper()
	full := filepath.Join(root, filepath.FromSlash(rel))
	if err := os.MkdirAll(filepath.Dir(full), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(full, []byte(content), 0o600); err != nil {
		t.Fatal(err)
	}
}

// link makes a symlink, or a junction on Windows.
func link(t *testing.T, target, name string) {
	t.Helper()
	if runtime.GOOS == "windows" {
		if out, err := exec.Command("cmd", "/c", "mklink", "/J", name, target).CombinedOutput(); err != nil {
			t.Fatalf("mklink: %v: %s", err, out)
		}
		return
	}
	if err := os.Symlink(target, name); err != nil {
		t.Fatal(err)
	}
}

func testOptions(t *testing.T) Options {
	t.Helper()
	base := t.TempDir()
	o := Options{
		Roots:  Roots{Workspace: filepath.Join(base, "ws"), CYDData: filepath.Join(base, "data", "cyd_creator"), GameData: filepath.Join(base, "data")},
		Budget: 1 << 30, StagingDir: filepath.Join(base, "staging"),
	}
	o.Roots.Games = o.Roots.Workspace
	for _, dir := range []string{o.Roots.Workspace, o.Roots.CYDData, o.StagingDir} {
		if err := os.MkdirAll(dir, 0o700); err != nil {
			t.Fatal(err)
		}
	}
	return o
}

// collect plans, writes and reads the archive back through its index.
func collect(t *testing.T, o Options) (map[string]string, Report) {
	t.Helper()
	selection, _, err := Plan(context.Background(), o)
	if err != nil {
		t.Fatal(err)
	}
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	report, err := Write(context.Background(), zw, selection)
	if err != nil {
		t.Fatal(err)
	}
	if err := zw.Close(); err != nil {
		t.Fatal(err)
	}
	zr, err := zip.NewReader(bytes.NewReader(buf.Bytes()), int64(buf.Len()))
	if err != nil {
		t.Fatal(err)
	}
	content := map[string]string{}
	for _, f := range zr.File {
		if _, twice := content[f.Name]; twice {
			t.Fatalf("%s is in the archive twice", f.Name)
		}
		r, err := f.Open()
		if err != nil {
			t.Fatal(err)
		}
		data, err := io.ReadAll(r)
		if err != nil {
			t.Fatal(err)
		}
		r.Close()
		content[f.Name] = string(data)
	}
	got := map[string]string{}
	if _, err := ReadIndex(strings.NewReader(content[IndexPath]), func(e Entry) error {
		if e.Dir {
			got[e.Path+"/"] = ""
			return nil
		}
		data, ok := content[e.Path]
		if !ok || int64(len(data)) != e.Size {
			t.Errorf("%s: index does not match the archive", e.Path)
		}
		got[e.Path] = data
		return nil
	}); err != nil {
		t.Fatal(err)
	}
	if len(content) != len(got)+1-strings.Count(strings.Join(slices.Collect(maps.Keys(got)), "\n")+"\n", "/\n") {
		t.Errorf("archive has unindexed entries: %d entries, %d indexed", len(content), len(got))
	}
	if left, err := os.ReadDir(o.StagingDir); err != nil || len(left) != 0 {
		t.Errorf("staging left behind: %v %v", left, err)
	}
	return got, report
}

func TestCollectWorkspace(t *testing.T) {
	o := testOptions(t)
	ws := o.Roots.Workspace
	want := map[string]string{
		"Documents/a.txt": "hello", "Documents/zero.bin": string(make([]byte, 2<<20)), "Documents/notes.db": "no database",
		"Documents/big.bin": strings.Repeat("b", spoolMemory+10), "repo/.git/config": "[core]", "CYD/unknown/x.ino": "x",
		"Games/unknown/index.html": "<p>", "venv/mine.txt": "not a virtualenv",
	}
	for rel, content := range want {
		put(t, ws, rel, content)
	}
	for _, rel := range []string{
		"Trash/old.txt", "repo/node_modules/x.js", "tool/.venv/pyvenv.cfg", ".cyd-creator-staging/j/a", "CYD/a.cyd-backup-publish_1/a",
		"Apps/x.replace-20260101000000.000000001/a", "Documents/.aurago-write-ABC", "live.db", ".aurago-restore/1/new",
	} {
		put(t, ws, rel, "leave")
	}
	if err := os.MkdirAll(filepath.Join(ws, "Empty", "inner"), 0o700); err != nil {
		t.Fatal(err)
	}
	outside := t.TempDir()
	put(t, outside, "secret.txt", "outside")
	link(t, outside, filepath.Join(ws, "linked"))
	o.ExcludeFile = func(abs string) bool { return filepath.Base(abs) == "live.db" }
	o.Bundled = func(rel string) (bool, error) { return false, nil }

	got, report := collect(t, o)
	expected := map[string]string{PrefixFiles + "Empty/inner/": ""}
	for rel, content := range want {
		expected[PrefixFiles+rel] = content
	}
	if !maps.Equal(got, expected) {
		t.Errorf("entries = %v", slices.Sorted(maps.Keys(got)))
	}
	if report.Files != len(want) || report.SkippedCounts[ReasonLink] != 1 || len(report.SkippedCounts) != 1 {
		t.Errorf("report = %d files, %v", report.Files, report.SkippedCounts)
	}
	if o := report.Omitted; o[OmittedTrash] != 1 || o[OmittedCaches] != 2 || o[OmittedTemporary] != 5 || o[OmittedInternal] != 1 {
		t.Errorf("omitted = %v", o)
	}
}

func TestCollectBudgetAndSecrets(t *testing.T) {
	o := testOptions(t)
	ws := o.Roots.Workspace
	put(t, ws, "small.txt", "1234")
	put(t, ws, "large.txt", strings.Repeat("x", 100))
	put(t, ws, "huge.txt", strings.Repeat("x", 300))
	put(t, ws, ".env", "KEY=1")
	put(t, ws, "repo/.git/objects/ab", "obj")
	o.Budget, o.MaxFile, o.BudgetReason = 50, 200, ReasonNoSpace
	o.Sensitive = func(rel string) bool {
		if strings.Contains(rel, ".git") {
			t.Errorf("sensitive asked about %q", rel)
		}
		return path.Base(rel) == ".env"
	}
	got, report := collect(t, o)
	if want := []string{PrefixFiles + "repo/.git/objects/ab", PrefixFiles + "small.txt"}; !slices.Equal(slices.Sorted(maps.Keys(got)), want) {
		t.Errorf("entries = %v", slices.Sorted(maps.Keys(got)))
	}
	counts := map[string]int{ReasonSecretNoPassword: 1, ReasonNoSpace: 1, ReasonTooLarge: 1}
	if !maps.Equal(report.SkippedCounts, counts) {
		t.Errorf("skipped = %v", report.SkippedCounts)
	}

	o.Sensitive, o.Budget, o.MaxFile, o.MaxEntries = nil, 1<<20, 0, 2
	got, report = collect(t, o)
	if len(got) != 2 || report.SkippedCounts[ReasonTooManyFiles] != 3 {
		t.Errorf("entry limit: %v %v", slices.Sorted(maps.Keys(got)), report.SkippedCounts)
	}
	o.MaxEntries = 0
	if got, _ = collect(t, o); got[PrefixFiles+".env"] != "KEY=1" {
		t.Errorf("a password keeps secrets: %v", slices.Sorted(maps.Keys(got)))
	}

	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if selection, _, err := Plan(ctx, o); !errors.Is(err, context.Canceled) {
		t.Errorf("Plan = %v", err)
	} else if _, err := Write(context.Background(), zip.NewWriter(io.Discard), selection); err == nil {
		t.Error("Write accepted an incomplete selection")
	}
}

// Projects, blobs and builds with the game root equal to, inside or around the
// workspace: every live file is archived exactly once.
func TestCollectProjectsAndRoots(t *testing.T) {
	for _, layout := range []string{"same", "nested", "around"} {
		t.Run(layout, func(t *testing.T) {
			o := testOptions(t)
			switch layout {
			case "nested":
				o.Roots.Games = filepath.Join(o.Roots.Workspace, "studio")
			case "around":
				o.Roots.Games = filepath.Dir(o.Roots.Workspace)
			}
			ws, games := o.Roots.Workspace, o.Roots.Games
			put(t, ws, "doc.txt", "doc")
			put(t, ws, "CYD/clock/main.cpp", "cpp")
			put(t, ws, "CYD/clock/.env", "KEY=1")
			put(t, games, "Games/pong/index.html", "pong")
			put(t, games, "Games/pong/node_modules/x", "x")
			sha := strings.Repeat("a", 64)
			good := "ca978112ca1bbdcafac231b39a23dc4da786eff8147c4e72b9807785afee48bb" // sha256("a")
			put(t, o.Roots.CYDData, "blobs/ca/"+good, "a")
			put(t, o.Roots.GameData, "game_maker_blobs/aa/"+sha, "wrong content")
			put(t, o.Roots.CYDData, "artifacts/ccb_1/firmware.bin", "fw")
			put(t, o.Roots.CYDData, "transactions/t.json", "{}")

			locked, locks := false, 0
			lock := func(context.Context) (func(), error) {
				locked, locks = true, locks+1
				return func() { locked = false }, nil
			}
			o.Projects = []Project{
				{Kind: KindGameProject, Slug: "pong", Lock: lock},
				{Kind: KindCYDProject, Slug: "clock", Dir: filepath.Join(ws, "CYD", "clock"), Lock: lock},
				{Kind: KindCYDProject, Slug: "gone"},
			}
			o.Blobs = []Blob{{Kind: KindCYDBlob, SHA256: good, Size: -1}, {Kind: KindGameBlob, SHA256: sha}}
			o.Builds = []string{"ccb_1", "ccb_failed"}
			o.Sensitive = func(rel string) bool { return path.Base(rel) == ".env" }
			testAfterOpen = func(rel string) {
				if locked != (rel == "CYD/clock/main.cpp" || rel == "Games/pong/index.html") {
					t.Errorf("reading %s with locked=%v", rel, locked)
				}
			}
			defer func() { testAfterOpen = nil }()

			got, report := collect(t, o)
			want := map[string]string{
				PrefixFiles + "doc.txt":                   "doc",
				PrefixCYDProjects + "clock/main.cpp":      "cpp",
				PrefixGameProjects + "pong/index.html":    "pong",
				PrefixCYDBlobs + "ca/" + good:             "a",
				PrefixCYDArtifacts + "ccb_1/firmware.bin": "fw",
			}
			if !maps.Equal(got, want) {
				t.Errorf("entries = %v", slices.Sorted(maps.Keys(got)))
			}
			counts := map[string]int{ReasonSecretNoPassword: 1, ReasonProjectUnavailable: 1, ReasonUnreadable: 1}
			if !maps.Equal(report.SkippedCounts, counts) {
				t.Errorf("skipped = %v %v", report.SkippedCounts, report.Skipped)
			}
			if locks != 2 || locked {
				t.Errorf("locks = %d, held %v", locks, locked)
			}
		})
	}
}

func TestCollectChangingFile(t *testing.T) {
	o := testOptions(t)
	ws := o.Roots.Workspace
	put(t, ws, "log.txt", "start")
	put(t, ws, "once.txt", "once")
	put(t, ws, "CYD/clock/a.log", "a")
	put(t, ws, "CYD/clock/b.txt", "b")
	o.Projects = []Project{{Kind: KindCYDProject, Slug: "clock"}}
	reads := map[string]int{}
	testAfterOpen = func(rel string) {
		reads[rel]++
		if rel == "log.txt" || rel == "CYD/clock/a.log" || rel == "once.txt" && reads[rel] == 1 {
			file, err := os.OpenFile(filepath.Join(ws, filepath.FromSlash(rel)), os.O_WRONLY|os.O_APPEND, 0)
			if err != nil {
				t.Fatal(err)
			}
			defer file.Close()
			if _, err := file.WriteString("more"); err != nil {
				t.Fatal(err)
			}
		}
	}
	defer func() { testAfterOpen = nil }()

	got, report := collect(t, o)
	if len(got) != 1 || got[PrefixFiles+"once.txt"] != "oncemore" {
		t.Errorf("entries = %v", got)
	}
	counts := map[string]int{ReasonChangedWhileReading: 1, ReasonProjectUnavailable: 1}
	if !maps.Equal(report.SkippedCounts, counts) || reads["log.txt"] != 2 || reads["CYD/clock/a.log"] != 2 {
		t.Errorf("skipped = %v, reads = %v", report.SkippedCounts, reads)
	}
}
