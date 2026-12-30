package upkeep

import (
	"context"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func (f *fixture) git(args ...string) string {
	f.t.Helper()
	cmd := exec.Command("git", append([]string{"-C", f.root, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "-c", "commit.gpgsign=false"}, args...)...)
	out, err := cmd.CombinedOutput()
	if err != nil {
		f.t.Fatalf("git %v: %v: %s", args, err, out)
	}
	return strings.TrimSpace(string(out))
}

func (f *fixture) qaSnapshot(day, label, pin string, order int64) string {
	f.t.Helper()
	dir := StateDir + "/qa-" + day + "/rollback-" + label
	f.git("commit", "--allow-empty", "-qm", label)
	sha := f.git("rev-parse", "HEAD")
	f.write(dir+"/base", []byte(sha+"\n"))
	f.write(dir+"/candidate", []byte(sha+"\n"))
	f.write(dir+"/pin", []byte(pin+"\n"))
	f.write(dir+"/aurago_linux", []byte(pin+"|"+label))
	f.git("bundle", "create", dir+"/pre-update.bundle", "HEAD")
	ts := time.Unix(order, 0)
	if err := os.Chtimes(filepath.Join(f.root, dir, "pin"), ts, ts); err != nil {
		f.t.Fatal(err)
	}
	return dir
}

func (f *fixture) expectPath(rel string, present bool) {
	f.t.Helper()
	_, err := os.Lstat(filepath.Join(f.root, rel))
	if present && err != nil || !present && !os.IsNotExist(err) {
		f.t.Fatalf("expected %s present=%v, got %v", rel, present, err)
	}
}

func TestQARetentionAcrossBatches(t *testing.T) {
	for _, only := range []bool{false, true} {
		t.Run(fmt.Sprint("qa-only=", only), func(t *testing.T) {
			f := newFixture(t)
			f.options.QAOnly, f.options.AdoptLegacy = only, !only
			f.git("init", "-q")
			tx := f.update(1, false)
			f.update(2, false)
			f.update(3, false)
			shared, exclusive, archived := f.asset(2), f.asset(4), f.asset(5)
			f.write("bin/qa27-panes", []byte(archived+"|archived"))
			f.write(StateDir+"/work.abc123/temp", []byte("work"))
			first := f.qaSnapshot("20261228", "first", exclusive, 1)
			if err := os.Mkdir(filepath.Join(f.root, first, "source-bundles"), 0700); err != nil {
				t.Fatal(err)
			}
			f.git("bundle", "create", first+"/source-bundles/incoming.bundle", "HEAD")
			second := f.qaSnapshot("20261228", "second", archived, 2)
			third := f.qaSnapshot("20261229", "third", shared, 3)
			fourth := f.qaSnapshot("20261228", "fourth", f.asset(6), 4)
			fifth := f.qaSnapshot("20261230", "fifth", f.asset(7), 5)
			if err := os.Chtimes(filepath.Join(f.root, first), time.Now(), time.Now()); err != nil {
				t.Fatal(err)
			}
			f.options.Apply = false
			preview, err := f.clean()
			if err != nil {
				t.Fatal(err)
			}
			var pending int
			for _, e := range preview.Entries {
				if e.Action == "delete" && qaRollback.MatchString(filepath.Base(e.Path)) {
					pending++
				}
			}
			if pending != 3 {
				t.Fatalf("expected 3 obsolete QA rollbacks, got %d", pending)
			}
			f.expectPath(first, true)
			f.expectPath("assets/web/"+exclusive, true)
			f.options.Apply = true
			if _, err := f.clean(); err != nil {
				t.Fatal(err)
			}
			for _, p := range []string{first, second, third, "assets/web/" + exclusive} {
				f.expectPath(p, false)
			}
			for _, p := range []string{fourth, fifth, "assets/web/" + shared, "assets/web/" + archived} {
				f.expectPath(p, true)
			}
			f.expectPath(StateDir+"/transactions/"+tx, only)
			f.expectPath(StateDir+"/work.abc123", only)
			f.expectPath("data/"+ResultFile, !only)
			if r, err := f.clean(); err != nil || r.Freed != 0 {
				t.Fatalf("repeat cleanup: %+v %v", r, err)
			}
		})
	}
}

func TestQARetentionFailsClosed(t *testing.T) {
	f := newFixture(t)
	f.git("init", "-q")
	pin := f.asset(9)
	old := f.qaSnapshot("20261228", "old", pin, 1)
	f.qaSnapshot("20261228", "next", f.asset(10), 2)
	latest := f.qaSnapshot("20261228", "last", f.asset(11), 3)
	f.write(latest+"/pin", []byte(pin))
	if _, err := f.clean(); err == nil {
		t.Fatal("mismatched pin accepted")
	}
	f.write(latest+"/pin", []byte(f.asset(11)))
	f.write(old+"/unexpected", []byte("manual data"))
	if _, err := f.clean(); err == nil {
		t.Fatal("unknown content accepted")
	}
	if err := os.Remove(filepath.Join(f.root, old, "unexpected")); err != nil {
		t.Fatal(err)
	}
	f.write(old+"/candidate", []byte(strings.Repeat("b", 40)))
	if _, err := f.clean(); err == nil || !strings.Contains(err.Error(), "QA history") {
		t.Fatalf("unmerged QA history: %v", err)
	}
	f.write(old+"/candidate", []byte(f.git("rev-parse", "HEAD")))
	f.options.Health = func(context.Context, string) error {
		f.write(old+"/base", []byte(strings.Repeat("a", 40)))
		return nil
	}
	if _, err := f.clean(); err == nil || !strings.Contains(err.Error(), "QA rollback changed") {
		t.Fatalf("changed snapshot: %v", err)
	}
	f.expectPath(old, true)
	f.expectPath("assets/web/"+pin, true)
}
