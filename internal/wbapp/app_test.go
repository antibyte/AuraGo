package wbapp

import (
	"archive/zip"
	"bytes"
	"context"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"

	"aurago/internal/wasbas/service"
)

func TestStore(t *testing.T) {
	dir := t.TempDir()
	root, err := OpenDir(dir)
	if err != nil {
		t.Fatalf("open %s %v", dir, err)
	}
	root.Close()
	s := Store{Dir: dir, Allow: func(string) bool { return true }, Schema: Schema{Queries: map[string]string{"adults": "SELECT name FROM customers WHERE age >= :age"}}}
	call := func(op string, args ...string) Reply { return s.Do(t.Context(), Request{op, args}) }
	must := func(op string, args ...string) string {
		t.Helper()
		r := call(op, args...)
		if r.Error != "" {
			t.Fatalf("%s: %v", op, r)
		}
		return r.Value
	}
	must("file_write", "data/test.txt", "new")
	must("file_append", "test.txt", " line")
	if got := must("file_read", "test.txt"); got != "new line" {
		t.Fatal(got)
	}
	for _, p := range []string{"../other", "data/../../other", "/dev/tty", "C:/other", "data/NUL.txt", "data/key:stream", "data/.wasbas", "assets/image", "data/file.bas", "wasbas.json"} {
		if r := call("file_write", p, "bad"); r.Error == "" {
			t.Error(p)
		}
	}
	other := filepath.Join(dir, "other")
	if err := os.WriteFile(other, []byte("secret"), 0600); err != nil {
		t.Fatal(err)
	}
	for i, link := range []func(string, string) error{os.Link, os.Symlink} {
		path := filepath.Join(dir, "data", "alias")
		if err := link(other, path); err != nil {
			t.Logf("link unavailable %d: %v", i, err)
			continue
		}
		if call("file_read", "alias").Error == "" || call("file_write", "alias", "blocked").Error == "" {
			t.Error("link accepted")
		}
		os.Remove(path)
	}
	must("db_open", "shop")
	must("db_create_table", "shop", "customers", `{"name":"TEXT PRIMARY KEY","age":"INTEGER"}`)
	must("db_insert", "shop", "customers", `{"name":"Max","age":42}`)
	if got := must("db_query", "shop", "adults", `{"age":18}`); !strings.Contains(got, "Max") {
		t.Fatal(got)
	}
	must("db_update", "shop", "customers", `{"age":10}`, `{"name":"Max"}`)
	if got := must("db_select", "shop", "customers", "{}"); !strings.Contains(got, "10") {
		t.Fatal(got)
	}
	if call("db_delete", "shop", "customers", "{}").Error == "" {
		t.Error("unfiltered delete")
	}
	must("db_delete", "shop", "customers", `{"name":"Max"}`)
	must("db_close", "shop")
	if got := must("db_select", "shop", "customers", "{}"); got != "[]" {
		t.Fatal(got)
	}
	for _, sql := range []string{"ATTACH 'x' AS b", "PRAGMA database_list", "SELECT * FROM customers;DELETE FROM customers", "SELECT load_extension('foo')", "SELECT * FROM sqlite_schema"} {
		if _, _, e := namedSelect(sql, nil); e == nil {
			t.Error(sql)
		}
	}
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	if s.Do(ctx, Request{"file_write", []string{"test.txt", "x"}}).Error == "" {
		t.Error("cancelled write")
	}
	s.MaxFile = 4
	if call("file_write", "x", "12345").Error == "" {
		t.Error("limit")
	}
	s.MaxFile = 1024
	var wg sync.WaitGroup
	for i := 0; i < 8; i++ {
		wg.Go(func() {
			if r := call("file_append", "test.txt", "x"); r.Error != "" {
				t.Error(r)
			}
		})
	}
	wg.Wait()
	if got := must("file_read", "test.txt"); got != "new linexxxxxxxx" {
		t.Fatal(got)
	}
}

func TestThreadsRejectedInServerActions(t *testing.T) {
	_, e := Compile(t.Context(), []service.File{
		{Path: "wasbas.json", Text: `{"entry":"src/main.bas","backend":{"actions":{"act":{"function":"Act","fields":{}}}}}`},
		{Path: "src/main.bas", Text: "Print 42\n"},
		{Path: "server/api.bas", Text: `Function Twice(n As Integer) As Integer
 Return n * 2
End Function
Function Act(payload As String) As String
 Dim t = Thread Twice(2)
 Return "{}"
End Function
`}})
	if e == nil {
		t.Fatal("Compile accepted a thread in a server action")
	}
	if !strings.Contains(e.Error(), "threads are not available in server actions") || strings.Contains(e.Error(), "forbidden server import") {
		t.Fatalf("unexpected error: %v", e)
	}
}

func TestDevicesRejectedInServerActions(t *testing.T) {
	_, e := Compile(t.Context(), []service.File{
		{Path: "wasbas.json", Text: `{"entry":"src/main.bas","backend":{"actions":{"act":{"function":"Act","fields":{}}}}}`},
		{Path: "src/main.bas", Text: "Print 42\n"},
		{Path: "server/api.bas", Text: `Function Act(payload As String) As String
 If MicOn() Then Return "{}"
 Return "{}"
End Function
`}})
	if e == nil {
		t.Fatal("Compile accepted a microphone call in a server action")
	}
	if !strings.Contains(e.Error(), "the microphone, the camera and AI models are not available in server actions") || strings.Contains(e.Error(), "forbidden server import") {
		t.Fatalf("unexpected error: %v", e)
	}
}

func TestServerFunctionAndArchive(t *testing.T) {
	d, e := Compile(t.Context(), []service.File{
		{Path: "wasbas.json", Text: `{"entry":"src/main.bas","backend":{"actions":{"score":{"function":"AddScore","fields":{"points":"number"}}}}}`},
		{Path: "src/main.bas", Text: "Print 42\n"},
		{Path: "server/api.bas", Text: `Function AddScore(payload As String) As String
 Dim points As Integer
 points = Val(JsonGet(payload, "/points"))
 If points < 0 Or points > 100000 Then
  Return "{""error"":""invalid_score""}"
 End If
 Return "{""ok"":true}"
End Function
`}})
	if e != nil {
		t.Fatal(e)
	}
	page := []byte(packageMarker + `{"backend":true,"assets":{}}</script>`)
	raw, e := Pack(page, d)
	if e != nil {
		t.Fatal(e)
	}
	p, e := LoadPackage(raw, Digest(raw))
	if e != nil {
		t.Fatal(e)
	}
	for payload, want := range map[string]string{`{"points":850}`: `{"ok":true}`, `{"points":-1}`: `{"error":"invalid_score"}`} {
		r := p.Actions["score"].Run(t.Context(), Info{Mode: "backend"}, payload, nil)
		if r.Value != want {
			t.Errorf("%s: %+v", payload, r)
		}
	}
	if r := p.Actions["score"].Run(t.Context(), Info{}, "{}", nil); r.Error != "invalid_input" {
		t.Error(r)
	}
	if bytes.Contains(p.Page, []byte("AddScore")) {
		t.Fatal("private action leaked")
	}
	var b bytes.Buffer
	if e = Download(&b, true, []byte("binary"), raw); e != nil {
		t.Fatal(e)
	}
	z, e := zip.NewReader(bytes.NewReader(b.Bytes()), int64(b.Len()))
	if e != nil || len(z.File) != 2 {
		t.Fatal(e)
	}
	a := p.Actions["score"]
	a.Image = []byte("bad magic")
	if a.Verify(t.Context()) {
		t.Fatal("unverified server image")
	}
	if (Action{Grants: []string{"database.named_queries"}}).validGrants() {
		t.Fatal("query without a read grant")
	}
	raw[0] ^= 1
	if _, e = LoadPackage(raw, p.Hash); e == nil {
		t.Error("changed archive accepted")
	}
}

func TestAIRejectedInServerActions(t *testing.T) {
	_, e := Compile(t.Context(), []service.File{
		{Path: "wasbas.json", Text: `{"entry":"src/main.bas","backend":{"actions":{"act":{"function":"Act","fields":{}}}}}`},
		{Path: "src/main.bas", Text: "Print 42\n"},
		{Path: "server/api.bas", Text: `Function Act(payload As String) As String
 If AiReady() Then Return "{}"
 Return "{}"
End Function
`}})
	if e == nil {
		t.Fatal("Compile accepted an AI call in a server action")
	}
	if !strings.Contains(e.Error(), "the microphone, the camera and AI models are not available in server actions") || strings.Contains(e.Error(), "forbidden server import") {
		t.Fatalf("unexpected error: %v", e)
	}
}
