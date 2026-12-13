package notebooks

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func TestNotebookCellIdentityAndShape(t *testing.T) {
	for _, cell := range []string{"null", `{"id":"a","cell_type":"code","source":"a","outputs":{}}`, `{"id":"a","cell_type":"code","source":[5]}`, `{"id":"a","cell_type":"code","source":"x","outputs":[null]}`, `{"id":"bad id","cell_type":"code","source":"x"}`} {
		if Validate([]byte(`{"nbformat":4,"nbformat_minor":5,"metadata":{},"cells":[`+cell+`]}`)) == nil {
			t.Errorf("accepted malformed cell %s", cell)
		}
	}
	raw := []byte(`{"nbformat":4,"nbformat_minor":4,"metadata":{},"cells":[{"cell_type":"code","metadata":{},"source":"first","execution_count":null,"outputs":[]},{"cell_type":"code","metadata":{},"id":"cell-0","source":"second","Source":"unknown extension","ID":"extra","execution_count":null,"outputs":[]}]}`)
	loaded, err := parseDocument(raw)
	if err != nil || strings.Join(loaded.CellIDs, ",") != "cell-0-1,cell-0" || string(loaded.Content) != string(raw) || loaded.Revision != revision(raw) {
		t.Fatal("canonical mapping or original content lost", loaded.CellIDs, err)
	}
	for id, want := range map[string]string{"cell-0": "second", "cell-0-1": "first"} {
		got, err := CellSource(Document{Content: raw}, id)
		if err != nil || got != want {
			t.Fatalf("%s: got %q, want %q (%v)", id, got, want, err)
		}
	}
}

type retryRecoveryRuntime struct {
	Runtime
	calls, ensures atomic.Int32
}

func (a *retryRecoveryRuntime) Cleanup(context.Context) error {
	if a.calls.Add(1) == 1 {
		return errors.New("temporary Docker outage")
	}
	return nil
}
func (a *retryRecoveryRuntime) EnsureImage(context.Context) error {
	a.ensures.Add(1)
	return errors.New("recovered to image step")
}
func TestNotebookRetriesRecoveryAfterDockerOutage(t *testing.T) {
	s, d, p, _, _ := documentFixture(t)
	if err := os.WriteFile(filepath.Join(s.Root, p.ID, "book.ipynb"), []byte(preservedNotebook), 0600); err != nil {
		t.Fatal(err)
	}
	r := &retryRecoveryRuntime{}
	k := NewKernels(context.Background(), s, d, r)
	defer k.Close()
	for i := 1; i <= 2; i++ {
		session, err := k.Start(p.ID, "book.ipynb", nil, false)
		if err != nil {
			t.Fatal(err)
		}
		deadline := time.Now().Add(4 * time.Second)
		for time.Now().Before(deadline) {
			for _, j := range k.List() {
				if j.ID == session.ID && j.Status == "stopped" {
					goto done
				}
			}
			time.Sleep(10 * time.Millisecond)
		}
		t.Fatal("session did not stop")
	done:
	}
	if r.calls.Load() != 2 || r.ensures.Load() != 1 {
		t.Fatalf("cleanup calls=%d, image attempts=%d", r.calls.Load(), r.ensures.Load())
	}
}
func TestNotebookActiveSessionProtectsFile(t *testing.T) {
	s, d, p, _, _ := documentFixture(t)
	if err := os.WriteFile(filepath.Join(s.Root, p.ID, "book.ipynb"), []byte(preservedNotebook), 0600); err != nil {
		t.Fatal(err)
	}
	k := &Kernels{storage: s, documents: d, sessions: map[string]*Session{"s": {ID: "s", Project: p.ID, File: "book.ipynb", Status: "idle"}}}
	files, err := s.Files(p.ID)
	if err != nil || len(files) != 1 {
		t.Fatal(files, err)
	}
	if err := k.DeleteProjectFile(p.ID, "book.ipynb", files[0].Stamp); err == nil || !strings.Contains(err.Error(), "stop") {
		t.Fatal("active notebook removal not refused", err)
	}
	if _, err := d.Load(p.ID, "book.ipynb"); err != nil {
		t.Fatal(err)
	}
}

func TestNotebookQuotaUsesCommittedReplacementSize(t *testing.T) {
	s, d, p, mu, c := documentFixture(t)
	mu.Lock()
	c.MaxStorageMB = 1
	mu.Unlock()
	raw := strings.Replace(preservedNotebook, "answer = 40", strings.Repeat("x", 700000), 1)
	if err := os.WriteFile(filepath.Join(s.Root, p.ID, "book.ipynb"), []byte(raw), 0600); err != nil {
		t.Fatal(err)
	}
	doc, err := d.Load(p.ID, "book.ipynb")
	if err != nil {
		t.Fatal(err)
	}
	next := strings.Replace(raw, strings.Repeat("x", 700000), strings.Repeat("y", 500000), 1)
	_, err = d.Save(context.Background(), p.ID, "book.ipynb", doc.Revision, []byte(next))
	if err != nil {
		t.Fatalf("smaller replacement rejected: %v", err)
	}
}
