package models

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func tinyModel(body string) Model {
	sum := sha256.Sum256([]byte(body))
	return Model{Name: "tiny", Repo: "x/tiny", Revision: "rev", File: "tiny.cact", License: "apache-2.0",
		Size: int64(len(body)), SHA256: hex.EncodeToString(sum[:])}
}

// tinyStore serves body through an httptest server behind the injected fetcher.
func tinyStore(t *testing.T, m Model, body string) (*Store, *int32, string) {
	t.Helper()
	var hits int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		atomic.AddInt32(&hits, 1)
		time.Sleep(50 * time.Millisecond)
		io.WriteString(w, body)
	}))
	t.Cleanup(srv.Close)
	fetch := func(ctx context.Context, url string) (io.ReadCloser, error) {
		if !strings.HasPrefix(url, "https://huggingface.co/x/tiny/resolve/rev/tiny.cact") {
			t.Errorf("unexpected url %q", url)
		}
		req, _ := http.NewRequestWithContext(ctx, "GET", srv.URL, nil)
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			return nil, err
		}
		return resp.Body, nil
	}
	dir := t.TempDir()
	s := NewStore(dir, fetch)
	s.lookup = func(n string) (Model, bool) { return m, n == m.Name }
	return s, &hits, dir
}

func TestCatalogPins(t *testing.T) {
	c := Catalog()
	if len(c) != 3 || c[0].Name != "needle3" || c[1].Name != "whistle" || c[2].Name != "mirage" {
		t.Fatalf("catalogue = %+v", c)
	}
	m, ok := Lookup("needle3")
	if !ok || m.Size != 35335380 || !strings.HasPrefix(m.SHA256, "c9d915ec") {
		t.Fatalf("needle3 = %+v", m)
	}
	want := "https://huggingface.co/Cactus-Compute/needle3/resolve/c95d25b4efa1e9601e785d92438e4ade0dbddbf8/needle3.cact"
	if URL(m) != want {
		t.Fatalf("url = %s", URL(m))
	}
	if _, ok := Lookup("../x"); ok {
		t.Fatal("unknown name accepted")
	}
	if EngineInfo.Files["cactus.wasm"].Size != 1409412 {
		t.Fatal("engine pin")
	}
}

func TestGoodDownloadIsReady(t *testing.T) {
	body := strings.Repeat("abc", 1000)
	m := tinyModel(body)
	s, _, dir := tinyStore(t, m, body)
	if st := s.Status("tiny"); st.State != "missing" {
		t.Fatalf("before = %+v", st)
	}
	var last int64
	if err := s.Ensure(context.Background(), "tiny", func(n int64) { last = n }); err != nil {
		t.Fatal(err)
	}
	if last != m.Size {
		t.Fatalf("progress ended at %d", last)
	}
	st := s.Status("tiny")
	if st.State != "ready" || st.Loaded != m.Size {
		t.Fatalf("after = %+v", st)
	}
	if _, err := os.Stat(filepath.Join(dir, "tiny.cact.part")); err == nil {
		t.Fatal("part file left")
	}
	f, err := s.Open("tiny")
	if err != nil {
		t.Fatal(err)
	}
	f.Close()
}

func TestWrongBytesFailChecksum(t *testing.T) {
	m := tinyModel(strings.Repeat("abc", 100))
	s, _, dir := tinyStore(t, m, strings.Repeat("abd", 100))
	err := s.Ensure(context.Background(), "tiny", nil)
	var e *Error
	if !errors.As(err, &e) || e.Reason != "checksum" {
		t.Fatalf("err = %v", err)
	}
	if st := s.Status("tiny"); st.State != "failed" || st.Reason != "checksum" {
		t.Fatalf("status = %+v", st)
	}
	entries, _ := os.ReadDir(dir)
	if len(entries) != 0 {
		t.Fatalf("files left: %v", entries)
	}
	if _, err := s.Open("tiny"); err == nil {
		t.Fatal("Open of a failed model succeeded")
	}
}

func TestOversizeBodyFails(t *testing.T) {
	m := tinyModel(strings.Repeat("a", 100))
	s, _, dir := tinyStore(t, m, strings.Repeat("a", 5000))
	if err := s.Ensure(context.Background(), "tiny", nil); err == nil {
		t.Fatal("oversize body accepted")
	}
	if st := s.Status("tiny"); st.State != "failed" {
		t.Fatalf("status = %+v", st)
	}
	entries, _ := os.ReadDir(dir)
	if len(entries) != 0 {
		t.Fatalf("files left: %v", entries)
	}
}

func TestOpenRefusesNotReady(t *testing.T) {
	m := tinyModel("hello")
	s, _, dir := tinyStore(t, m, "hello")
	if _, err := s.Open("tiny"); err == nil {
		t.Fatal("Open of a missing model succeeded")
	}
	if _, err := s.Open("nope"); err == nil {
		t.Fatal("Open of an unknown name succeeded")
	}
	// A placed file with the right size but wrong bytes is not ready.
	os.WriteFile(filepath.Join(dir, "tiny.cact"), []byte("hellO"), 0o644)
	if _, err := s.Open("tiny"); err == nil {
		t.Fatal("Open of a corrupt file succeeded")
	}
	if st := s.Status("tiny"); st.State != "missing" {
		t.Fatalf("status = %+v", st)
	}
}

func TestPlacedFileIsReadyWithoutFetch(t *testing.T) {
	m := tinyModel("hello world")
	s, hits, dir := tinyStore(t, m, "hello world")
	os.WriteFile(filepath.Join(dir, "tiny.cact"), []byte("hello world"), 0o644)
	if st := s.Status("tiny"); st.State != "ready" {
		t.Fatalf("status = %+v", st)
	}
	if err := s.Ensure(context.Background(), "tiny", nil); err != nil {
		t.Fatal(err)
	}
	if s.Start("tiny") {
		t.Fatal("Start on a ready model returned true")
	}
	if atomic.LoadInt32(hits) != 0 {
		t.Fatal("fetched although the file was placed")
	}
}

func TestStartTwiceFetchesOnce(t *testing.T) {
	body := strings.Repeat("z", 4096)
	m := tinyModel(body)
	s, hits, _ := tinyStore(t, m, body)
	if !s.Start("tiny") {
		t.Fatal("first Start returned false")
	}
	if s.Start("tiny") {
		t.Fatal("second Start returned true")
	}
	deadline := time.Now().Add(5 * time.Second)
	for s.Status("tiny").State != "ready" {
		if time.Now().After(deadline) {
			t.Fatalf("not ready: %+v", s.Status("tiny"))
		}
		time.Sleep(10 * time.Millisecond)
	}
	if n := atomic.LoadInt32(hits); n != 1 {
		t.Fatalf("fetches = %d", n)
	}
	if s.Start("nope") {
		t.Fatal("Start of an unknown name returned true")
	}
}
