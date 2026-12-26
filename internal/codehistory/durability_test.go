package codehistory

import (
	"bytes"
	"context"
	"encoding/binary"
	"errors"
	"fmt"
	"io/fs"
	"maps"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

// A save, an agent turn and a second save, call by call. What a crash between or within
// two of the calls leaves behind must never look complete when it is not.

const crashSaved = "/workspace/saved"

var crashTurn = []string{"/workspace/a", "/workspace/b", "/workspace/large"}

// crashContent is larger than crashInline for two of the files.
func crashContent(path, when string) []byte {
	size := 40
	if path == crashSaved || path == "/workspace/large" {
		size = 4 << 10
	}
	return []byte(when + path + noise(size, uint64(len(when))))
}

const crashInline = 1 << 10

type crashStep struct {
	name   string
	run    func() error
	synced bool // the store promises that everything is on the disk afterwards
}

// crashSteps returns the calls. sealing runs in the middle of Seal.
func crashSteps(s *Store, sealing func()) []crashStep {
	ctx := context.Background()
	var id string
	save := func(when string) func() error {
		return func() error {
			_, _, err := s.Record(ctx, NewVersion{Workspace: testWS, Path: crashSaved, Content: crashContent(crashSaved, when), Source: SourceSave})
			return err
		}
	}
	after := func(path string) AfterFile { return AfterFile{Exists: true, Content: crashContent(path, "new")} }
	steps := []crashStep{
		{name: "save", run: save("old")},
		{name: "sync", run: func() error { return s.Sync(ctx) }, synced: true},
		{name: "begin", run: func() error {
			c, err := s.CreateCheckpoint(ctx, testWS, NewCheckpoint{})
			id = c.ID
			return err
		}},
	}
	for i, path := range crashTurn {
		steps = append(steps, crashStep{name: "before " + path, run: func() error {
			return s.RecordBefore(ctx, testWS, id, BeforeFile{Path: path, Existed: true, Content: crashContent(path, "old")})
		}})
		if i > 0 { // Seal has to ask for the first one
			steps = append(steps, crashStep{name: "after " + path, run: func() error { return s.RecordAfter(ctx, testWS, id, path, after(path)) }})
		}
	}
	return append(steps, crashStep{name: "seal", synced: true, run: func() error {
		_, err := s.Seal(ctx, testWS, id, func(_ context.Context, path string) (AfterFile, error) {
			sealing()
			return after(path), nil
		})
		return err
	}}, crashStep{name: "save again", run: save("new"), synced: true}) // the file of the replaced version is gone
}

// checkCrashed opens what a crash left behind and reports whether the saved file and the
// complete turn are there.
func checkCrashed(t *testing.T, dir string) (saved, complete bool) {
	t.Helper()
	ctx := context.Background()
	s, err := Open(dir, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	for _, round := range []string{"at the start", "after the repair"} {
		saved, complete = false, false
		versions, _, err := s.List(ctx, testWS, crashSaved, 0)
		if err != nil {
			t.Fatal(err)
		}
		for _, v := range versions {
			_, content, err := s.Get(ctx, testWS, v.ID)
			if err != nil || !bytes.Equal(content, crashContent(crashSaved, "old")) && !bytes.Equal(content, crashContent(crashSaved, "new")) {
				t.Errorf("%s: the saved version has %d bytes, %v", round, len(content), err)
			}
			saved = true
		}
		list, err := s.Checkpoints(ctx, testWS, "", 0)
		if err != nil {
			t.Fatal(err)
		}
		for _, c := range list {
			if c, err = s.Checkpoint(ctx, testWS, c.ID); err != nil {
				t.Fatal(err)
			}
			known := 0
			for _, f := range c.Files {
				if old, err := s.GetBlob(ctx, f.BeforeSHA); err != nil || !f.Restorable || !bytes.Equal(old, crashContent(f.Path, "old")) {
					t.Errorf("%s: %s before the turn: %d bytes, %v", round, f.Path, len(old), err)
				}
				if !f.AfterKnown {
					continue
				}
				known++
				if now, err := s.GetBlob(ctx, f.AfterSHA); err != nil || !bytes.Equal(now, crashContent(f.Path, "new")) {
					t.Errorf("%s: %s after the turn: %d bytes, %v", round, f.Path, len(now), err)
				}
			}
			complete = !c.Interrupted
			if c.State != CheckpointSealed || complete && known != len(crashTurn) {
				t.Errorf("%s: %s, interrupted %v, with %d of %d files", round, c.State, c.Interrupted, known, len(crashTurn))
			}
		}
		if err := s.Prune(ctx); err != nil {
			t.Fatal(err)
		}
	}
	return saved, complete
}

// The process is killed after every call and in the middle of Seal.
func TestKilledProcessLeavesNothingHalf(t *testing.T) {
	const stepVar, dirVar, sealing = "AURAGO_TEST_KILL_AFTER", "AURAGO_TEST_KILL_DIR", "sealing"
	kill := func(step string) {
		fmt.Println("killed after:", step)
		self, _ := os.FindProcess(os.Getpid())
		_ = self.Kill()
		select {}
	}
	if last := os.Getenv(stepVar); last != "" { // the process that is killed
		s, _ := openTestStore(t, os.Getenv(dirVar))
		s.inline = crashInline
		for _, step := range crashSteps(s, func() {
			if last == sealing {
				kill(sealing)
			}
		}) {
			if err := step.run(); err != nil {
				t.Fatalf("%s: %v", step.name, err)
			}
			if step.name == last {
				kill(last)
			}
		}
		t.Fatal("not killed")
	}
	s, _ := openTestStore(t, t.TempDir())
	names := []string{sealing}
	for _, step := range crashSteps(s, nil) {
		names = append(names, step.name)
	}
	for _, name := range names {
		t.Run(name, func(t *testing.T) {
			dir := t.TempDir()
			cmd := exec.Command(os.Args[0], "-test.run=^TestKilledProcessLeavesNothingHalf$")
			cmd.Env = append(os.Environ(), stepVar+"="+name, dirVar+"="+dir)
			if out, err := cmd.CombinedOutput(); err == nil || !strings.Contains(string(out), "killed after: "+name) {
				t.Fatalf("%v: %s", err, out)
			}
			// A crash of the process takes nothing back that a call has returned from.
			if saved, complete := checkCrashed(t, dir); !saved || complete != (name == "seal" || name == "save again") {
				t.Fatalf("saved %v, complete %v", saved, complete)
			}
		})
	}
}

// A power failure can also take back whatever was not synced: the log of the database then
// ends anywhere behind the last sync. This opens the store with every such end.
func TestPowerFailureLeavesNothingHalf(t *testing.T) {
	dir := t.TempDir()
	s, _ := openTestStore(t, dir)
	if err := s.Close(); err != nil { // so that the log holds only the steps
		t.Fatal(err)
	}
	s, _ = openTestStore(t, dir)
	s.inline = crashInline
	database, log := filepath.Join(dir, historyDBName), filepath.Join(dir, historyDBName+"-wal")
	read := func(path string) []byte {
		data, err := os.ReadFile(path)
		if err != nil && !errors.Is(err, fs.ErrNotExist) {
			t.Fatal(err)
		}
		return data
	}
	files := func() map[string][]byte {
		found := map[string][]byte{}
		_ = filepath.WalkDir(s.blobs, func(path string, entry fs.DirEntry, _ error) error {
			if !entry.IsDir() {
				rel, _ := filepath.Rel(dir, path)
				found[rel] = read(path)
			}
			return nil
		})
		return found
	}
	observed := canSeeUnsynced(t)
	start := read(database)
	synced, savedAt, completeAt := 0, -1, -1 // positions in the log
	present := files()
	tried, unfinished, waiting := map[string]bool{}, 0, uint64(0)
	for _, step := range crashSteps(s, func() {}) {
		if err := step.run(); err != nil {
			t.Fatalf("%s: %v", step.name, err)
		}
		written, now := read(log), files()
		if !bytes.Equal(start, read(database)) {
			t.Fatal("the log is not complete any more; the test needs smaller contents")
		}
		if observed {
			if n, _ := unsyncedPages(log); step.synced && n > 0 {
				t.Errorf("%s: %d pages of the log are not on the disk", step.name, n)
			} else {
				waiting = max(waiting, n)
			}
			for name := range now { // before the row that needs it
				if n, _ := unsyncedPages(filepath.Join(dir, name)); n > 0 {
					t.Errorf("%s: %d pages of %s are not on the disk", step.name, n, name)
				}
			}
		}
		during := maps.Clone(present) // a removed file is still there, a new one is there already
		maps.Copy(during, now)
		try := func(from int, files map[string][]byte) {
			for _, end := range logEnds(written) {
				key := fmt.Sprint(end, slices.Sorted(maps.Keys(files)))
				if end < from || tried[key] {
					continue
				}
				tried[key] = true
				crashed := t.TempDir()
				for name, data := range files {
					writeTestFile(t, filepath.Join(crashed, name), data)
				}
				writeTestFile(t, filepath.Join(crashed, historyDBName), start)
				writeTestFile(t, filepath.Join(crashed, historyDBName+"-wal"), written[:end])
				saved, complete := checkCrashed(t, crashed)
				if savedAt >= 0 && end >= savedAt && !saved || completeAt >= 0 && end >= completeAt && !complete {
					t.Errorf("%s, log ends at %d of %d: saved %v, complete %v", step.name, end, len(written), saved, complete)
				}
				if !complete {
					unfinished++
				}
			}
		}
		try(synced, during)
		present = now
		if step.synced {
			synced = len(written)
			switch step.name {
			case "sync":
				savedAt = synced
			case "seal":
				completeAt = synced
			}
		}
		try(synced, now)
	}
	if unfinished == 0 || unfinished == len(tried) || observed && waiting == 0 {
		t.Fatalf("%d of %d ends without a complete turn, up to %d pages between two syncs: this tests nothing", unfinished, len(tried), waiting)
	}
	t.Logf("%d ends of the log, %d of them without a complete turn; syncs observed: %v, up to %d pages between them",
		len(tried), unfinished, observed, waiting)
}

// logEnds returns where a log can end: after every transaction and within the next one.
func logEnds(log []byte) []int {
	const header, frameHeader = 32, 24
	ends := []int{0}
	if len(log) < header {
		return ends
	}
	frame := frameHeader + int(binary.BigEndian.Uint32(log[8:]))
	for at := header; at+frame <= len(log); at += frame {
		if binary.BigEndian.Uint32(log[at+4:]) == 0 { // not the last page of a transaction
			continue
		}
		ends = append(ends, at+frame)
		if torn := at + frame + frame/2; torn < len(log) {
			ends = append(ends, torn)
		}
	}
	return ends
}

func writeTestFile(t *testing.T, path string, data []byte) {
	t.Helper()
	if err := errors.Join(os.MkdirAll(filepath.Dir(path), 0o700), os.WriteFile(path, data, 0o600)); err != nil {
		t.Fatal(err)
	}
}

// canSeeUnsynced reports whether unsyncedPages works here.
func canSeeUnsynced(t *testing.T) bool {
	path := filepath.Join(t.TempDir(), "unsynced")
	writeTestFile(t, path, make([]byte, 64<<10))
	n, ok := unsyncedPages(path)
	return ok && n > 0
}

// A row never points to a file that could not be written, and the fast mode of the
// database is back after a sync.
func TestContentComesBeforeItsRow(t *testing.T) {
	s, _ := openTestStore(t, t.TempDir())
	s.inline = crashInline
	ctx := context.Background()
	id := newTestCheckpoint(t, s)
	large := crashContent("/workspace/large", "old")
	writeTestFile(t, filepath.Dir(s.blobPath(SHA256(large))), nil) // no folder can be created here
	if err := s.RecordBefore(ctx, testWS, id, BeforeFile{Path: "/workspace/large", Existed: true, Content: large}); err == nil {
		t.Fatal("recorded without its content")
	}
	if _, _, err := s.Record(ctx, NewVersion{Workspace: testWS, Path: "/workspace/large", Content: large, Source: SourceSave}); err == nil {
		t.Fatal("stored without its content")
	}
	if n := blobFiles(t, s); n != 1 { // the obstacle
		t.Fatalf("%d contents", n)
	}
	if c, err := s.Checkpoint(ctx, testWS, id); err != nil || len(c.Files) != 0 {
		t.Fatalf("%+v, %v", c, err)
	}
	record(t, s, "/workspace/small", "small", SourceSave)
	if err := s.Sync(ctx); err != nil {
		t.Fatal(err)
	}
	for range 4 { // every connection of the pool
		conn, err := s.db.Conn(ctx)
		if err != nil {
			t.Fatal(err)
		}
		defer conn.Close()
		var mode int
		if err := conn.QueryRowContext(ctx, `PRAGMA synchronous`).Scan(&mode); err != nil || mode != 1 {
			t.Fatalf("synchronous is %d, %v", mode, err)
		}
	}
}
