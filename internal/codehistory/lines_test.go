package codehistory

import (
	"context"
	"fmt"
	"math/rand/v2"
	"strings"
	"testing"
	"time"
)

func TestChangedLines(t *testing.T) {
	for _, test := range []struct {
		before, after  string
		added, deleted int
	}{
		{"", "", 0, 0},
		{"", "a\nb\n", 2, 0},
		{"a\nb", "", 0, 2},
		{"a\nb\n", "a\nb\n", 0, 0},
		{"a\nb\nc\n", "a\nx\nc\n", 1, 1},
		{"a\nb\n", "a\nb", 1, 1}, // the line break of the last line is gone
		{"a\r\nb\r\n", "a\nb\n", 2, 2},
		{"a\nb\nc\nd\n", "b\nc\nd\na\n", 1, 1},
		{"a\n\n\nb\n", "a\n\nb\n", 0, 1},
		{"a\na\na\n", "b\nb\n", 2, 3},
	} {
		if got, ok := changedLines(t.Context(), test.before, test.after); !ok || got != (lineCount{test.added, test.deleted}) {
			t.Errorf("%q -> %q: %+v, %v", test.before, test.after, got, ok)
		}
	}
}

// The numbers are the smallest possible ones, as a slow comparison of everything finds them.
func TestChangedLinesAreMinimal(t *testing.T) {
	random := rand.New(rand.NewPCG(1, 2))
	for range 3000 {
		text := func() []string {
			lines := make([]string, random.IntN(14))
			for i := range lines {
				lines[i] = string(rune('a'+random.IntN(5))) + "\n"
			}
			return lines
		}
		a, b := text(), text()
		common := make([][]int, len(a)+1) // of the first i and j lines
		for i := range common {
			common[i] = make([]int, len(b)+1)
			for j := 1; i > 0 && j <= len(b); j++ {
				if common[i][j] = max(common[i-1][j], common[i][j-1]); a[i-1] == b[j-1] {
					common[i][j] = common[i-1][j-1] + 1
				}
			}
		}
		same := common[len(a)][len(b)]
		want := lineCount{len(b) - same, len(a) - same}
		if got, ok := changedLines(t.Context(), strings.Join(a, ""), strings.Join(b, "")); !ok || got != want {
			t.Fatalf("%q -> %q: %+v, want %+v", a, b, got, want)
		}
	}
}

func TestSealCountsLines(t *testing.T) {
	s, _ := openTestStore(t, t.TempDir())
	ctx := t.Context()
	id := newTestCheckpoint(t, s)
	existing := func(path, content string) {
		before(t, s, id, BeforeFile{Path: path, Existed: true, Content: []byte(content)})
	}
	large := strings.Repeat("line\n", countedBytes/5+1)
	existing("/changed", "a\nb\nc\n")
	existing("/deleted", "a\nb\n")
	existing("/binary", "a\n")
	existing("/key", "a\n")
	existing("/.env", "A=1\n")
	existing("/large", "a\n")
	existing("/mode", "a\n")
	existing("/old name", "a\nb\n")
	existing("/unknown", "a\n")
	before(t, s, id, BeforeFile{Path: "/omitted", Existed: true, Omitted: true, Size: 5 << 20})
	before(t, s, id, BeforeFile{Path: "/created"})
	before(t, s, id, BeforeFile{Path: "/empty"})
	before(t, s, id, BeforeFile{Path: "/folder", Existed: true, Type: TypeFolder})
	before(t, s, id, BeforeFile{Path: "/new name", From: "/old name"})
	before(t, s, id, BeforeFile{Path: "/far", Existed: true, Omitted: true, Carried: true, Size: 4})
	before(t, s, id, BeforeFile{Path: "/moved", From: "/far"})
	after(t, s, id, "/moved", AfterFile{Exists: true, Omitted: true, Size: 4, Carried: true})
	c, err := s.Seal(ctx, testWS, id, func(ctx context.Context, path string) (AfterFile, error) {
		if path == "/unknown" {
			return AfterFile{}, fmt.Errorf("no answer")
		}
		return disk(map[string]string{"/changed": "a\nx\ny\nc\n", "/binary": "a\x00", "/key": "-----BEGIN " + "PRIVATE KEY-----\n", "/.env": "A=2\n",
			"/large": large, "/mode": "a\nb\n", "/omitted": "a\n", "/created": "1\n2", "/empty": "", "/new name": "a\nc\n"})(ctx, path)
	})
	if err != nil {
		t.Fatal(err)
	}
	want := map[string]string{"/changed": "+2 -1", "/deleted": "+0 -2", "/created": "+2 -0", "/empty": "+0 -0", "/mode": "+1 -0", "/new name": "+1 -1",
		"/old name": "+0 -2", "/moved": "+0 -0", "/binary": "", "/key": "", "/.env": "", "/large": "", "/unknown": "", "/omitted": "", "/folder": "", "/far": ""}
	seen := func(files []CheckpointFile) {
		t.Helper()
		if len(files) != len(want) {
			t.Errorf("%d files", len(files))
		}
		for _, f := range files {
			got := ""
			if f.Added != nil && f.Deleted != nil {
				got = fmt.Sprintf("+%d -%d", *f.Added, *f.Deleted)
			}
			if got != want[f.Path] {
				t.Errorf("%s: %q, want %q", f.Path, got, want[f.Path])
			}
		}
	}
	seen(c.Files)
	// The numbers are stored. A second call does not count again.
	if _, err := s.db.Exec(`DELETE FROM contents`); err != nil {
		t.Fatal(err)
	}
	if c, err = s.Seal(ctx, testWS, id, nil); err != nil {
		t.Fatal(err)
	}
	seen(c.Files)
}

// A turn that never ended properly has numbers for the files whose result is known.
func TestSealCountsLinesOfAnInterruptedTurn(t *testing.T) {
	s, _ := openTestStore(t, t.TempDir())
	id := newTestCheckpoint(t, s)
	before(t, s, id, BeforeFile{Path: "/a"})
	before(t, s, id, BeforeFile{Path: "/b"})
	after(t, s, id, "/a", AfterFile{Exists: true, Content: []byte("1\n")})
	c, err := s.Seal(t.Context(), testWS, id, nil)
	if err != nil || !c.Interrupted || len(c.Files) != 2 || c.Files[0].Added == nil || *c.Files[0].Added != 1 || c.Files[1].Added != nil {
		t.Fatalf("%+v, %v", c, err)
	}
}

// Counting ends in time and never fails the checkpoint.
func TestCountingLinesHasALimit(t *testing.T) {
	s, _ := openTestStore(t, t.TempDir())
	id := newTestCheckpoint(t, s)
	before(t, s, id, BeforeFile{Path: "/a"})
	after(t, s, id, "/a", AfterFile{Exists: true, Content: []byte("1\n")})
	c, _ := checkpointFiles(t, s, id)
	s.countLines(t.Context(), c, 0)
	if c, _ = checkpointFiles(t, s, id); c.Files[0].Added != nil {
		t.Errorf("%+v", c.Files[0])
	}
	// The worst case: many lines that both sides have, in another order.
	random := rand.New(rand.NewPCG(1, 2))
	shuffled := func() string {
		var text strings.Builder
		for range countedBytes / 2 {
			text.WriteByte(byte('a' + random.IntN(26)))
			text.WriteByte('\n')
		}
		return text.String()
	}
	a, b := shuffled(), shuffled()
	ctx, cancel := context.WithTimeout(t.Context(), 50*time.Millisecond)
	defer cancel()
	begin := time.Now()
	if _, ok := changedLines(ctx, a, b); ok {
		t.Error("the limit does not hold")
	}
	if took := time.Since(begin); took > 5*time.Second {
		t.Errorf("stopped after %v", took)
	}
}
