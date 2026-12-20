package lsp

import (
	"bufio"
	"context"
	"encoding/json"
	"io"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"aurago/internal/wasbas/format"
)

// session is a running server that the test talks to over in-memory pipes.
type session struct {
	t    *testing.T
	in   *io.PipeWriter
	out  *io.PipeWriter
	msgs chan []byte
	quit chan struct{}
	done chan error

	once   sync.Once
	exited bool
	exitEr error
	lastID int
}

func newSession(t *testing.T) *session {
	t.Helper()
	inR, inW := io.Pipe()
	outR, outW := io.Pipe()
	s := &session{
		t:    t,
		in:   inW,
		out:  outW,
		msgs: make(chan []byte, 256),
		quit: make(chan struct{}),
		done: make(chan error, 1),
	}
	go func() {
		defer close(s.msgs)
		r := bufio.NewReaderSize(outR, readBuffer)
		for {
			body, err := readMessage(r)
			if err != nil {
				return
			}
			select {
			case s.msgs <- body:
			case <-s.quit:
				return
			}
		}
	}()
	go func() { s.done <- Run(context.Background(), inR, outW, nil) }()
	t.Cleanup(s.close)
	return s
}

// close ends the session: the input closes, which stops the server.
func (s *session) close() {
	s.once.Do(func() {
		close(s.quit)
		_ = s.in.Close()
		if !s.exited {
			select {
			case <-s.done:
			case <-time.After(30 * time.Second):
				s.t.Error("the server did not stop")
			}
		}
		_ = s.out.Close()
	})
}

// wait returns what the server's Serve returned.
func (s *session) wait() error {
	s.t.Helper()
	if s.exited {
		return s.exitEr
	}
	select {
	case err := <-s.done:
		s.exited, s.exitEr = true, err
		return err
	case <-time.After(30 * time.Second):
		s.t.Fatal("the server did not stop")
		return nil
	}
}

func (s *session) sendRaw(body string) {
	s.t.Helper()
	if err := writeMessage(s.in, []byte(body)); err != nil {
		s.t.Fatalf("write message: %v", err)
	}
}

func (s *session) send(v any) {
	s.t.Helper()
	body, err := json.Marshal(v)
	if err != nil {
		s.t.Fatalf("marshal message: %v", err)
	}
	s.sendRaw(string(body))
}

func (s *session) request(method string, params any) int {
	s.t.Helper()
	s.lastID++
	s.send(map[string]any{"jsonrpc": "2.0", "id": s.lastID, "method": method, "params": params})
	return s.lastID
}

func (s *session) notify(method string, params any) {
	s.t.Helper()
	s.send(map[string]any{"jsonrpc": "2.0", "method": method, "params": params})
}

// next returns the next message of the server.
func (s *session) next() map[string]any {
	s.t.Helper()
	select {
	case body, ok := <-s.msgs:
		if !ok {
			s.t.Fatal("the server closed its output")
		}
		var msg map[string]any
		if err := json.Unmarshal(body, &msg); err != nil {
			s.t.Fatalf("message %q: %v", body, err)
		}
		return msg
	case <-time.After(30 * time.Second):
		s.t.Fatal("no message from the server")
		return nil
	}
}

// response returns the answer to a request, skipping notifications.
func (s *session) response(id int) map[string]any {
	s.t.Helper()
	for i := 0; i < 1000; i++ {
		msg := s.next()
		raw, ok := msg["id"]
		if !ok || raw == nil {
			continue
		}
		if n, isNumber := raw.(float64); isNumber && int(n) == id {
			return msg
		}
	}
	s.t.Fatalf("no response to request %d", id)
	return nil
}

// result returns the result of a request and fails on an error answer.
func (s *session) result(id int) any {
	s.t.Helper()
	msg := s.response(id)
	if rpcErr, ok := msg["error"]; ok && rpcErr != nil {
		s.t.Fatalf("request %d failed: %v", id, rpcErr)
	}
	return msg["result"]
}

// errorCode returns the JSON-RPC error code of a failed request.
func (s *session) errorCode(id int) int {
	s.t.Helper()
	msg := s.response(id)
	rpcErr, ok := msg["error"].(map[string]any)
	if !ok {
		s.t.Fatalf("response to request %d = %v, want an error", id, msg)
	}
	code, ok := rpcErr["code"].(float64)
	if !ok {
		s.t.Fatalf("error of request %d = %v, want a code", id, rpcErr)
	}
	return int(code)
}

// diagnostics waits for the next publishDiagnostics notification for uri.
func (s *session) diagnostics(uri string) map[string]any {
	s.t.Helper()
	for i := 0; i < 1000; i++ {
		msg := s.next()
		if msg["method"] != "textDocument/publishDiagnostics" {
			continue
		}
		params, ok := msg["params"].(map[string]any)
		if !ok || params["uri"] != uri {
			continue
		}
		return params
	}
	s.t.Fatalf("no diagnostics for %s", uri)
	return nil
}

// notifications returns the messages the server sent until it stays quiet for d.
func (s *session) notifications(d time.Duration) []map[string]any {
	s.t.Helper()
	var out []map[string]any
	for {
		select {
		case body, ok := <-s.msgs:
			if !ok {
				return out
			}
			var msg map[string]any
			if err := json.Unmarshal(body, &msg); err != nil {
				s.t.Fatalf("message %q: %v", body, err)
			}
			out = append(out, msg)
		case <-time.After(d):
			return out
		}
	}
}

func diagnosticItems(t *testing.T, params map[string]any) []map[string]any {
	t.Helper()
	raw, _ := params["diagnostics"].([]any)
	out := make([]map[string]any, 0, len(raw))
	for _, item := range raw {
		m, ok := item.(map[string]any)
		if !ok {
			t.Fatalf("diagnostic %v is not an object", item)
		}
		out = append(out, m)
	}
	return out
}

func findItem(items []map[string]any, code string) (map[string]any, bool) {
	for _, item := range items {
		if item["code"] == code {
			return item, true
		}
	}
	return nil, false
}

func itemStart(t *testing.T, item map[string]any) (int, int) {
	t.Helper()
	rng, ok := item["range"].(map[string]any)
	if !ok {
		t.Fatalf("diagnostic %v has no range", item)
	}
	start, ok := rng["start"].(map[string]any)
	if !ok {
		t.Fatalf("diagnostic %v has no start", item)
	}
	line, lineOK := start["line"].(float64)
	char, charOK := start["character"].(float64)
	if !lineOK || !charOK {
		t.Fatalf("diagnostic %v has no position", item)
	}
	return int(line), int(char)
}

func (s *session) initialize(root string) map[string]any {
	s.t.Helper()
	params := map[string]any{"capabilities": map[string]any{}}
	if root != "" {
		params["rootUri"] = uriFromPath(root)
	}
	id := s.request("initialize", params)
	result, ok := s.result(id).(map[string]any)
	if !ok {
		s.t.Fatalf("initialize result = %v, want an object", s.result(id))
	}
	s.notify("initialized", map[string]any{})
	return result
}

func (s *session) open(uri, text string) {
	s.t.Helper()
	s.notify("textDocument/didOpen", map[string]any{
		"textDocument": map[string]any{"uri": uri, "languageId": "wasbas", "version": 1, "text": text},
	})
}

func (s *session) change(uri string, version int, changes ...any) {
	s.t.Helper()
	s.notify("textDocument/didChange", map[string]any{
		"textDocument":   map[string]any{"uri": uri, "version": version},
		"contentChanges": changes,
	})
}

func position(uri string, line, char int) map[string]any {
	return map[string]any{
		"textDocument": map[string]any{"uri": uri},
		"position":     map[string]any{"line": line, "character": char},
	}
}

func textDocument(uri string) map[string]any {
	return map[string]any{"textDocument": map[string]any{"uri": uri}}
}

func TestServerRequiresInitialize(t *testing.T) {
	s := newSession(t)
	id := s.request("textDocument/hover", position("file:///workspace/main.bas", 0, 0))
	if got := s.errorCode(id); got != codeNotInitialized {
		t.Errorf("error code = %d, want %d", got, codeNotInitialized)
	}
}

func TestServerInitializeCapabilities(t *testing.T) {
	s := newSession(t)
	result := s.initialize("")
	caps, ok := result["capabilities"].(map[string]any)
	if !ok {
		t.Fatalf("initialize result = %v, want capabilities", result)
	}
	for _, name := range []string{"hoverProvider", "definitionProvider", "referencesProvider", "documentSymbolProvider", "documentFormattingProvider"} {
		if caps[name] != true {
			t.Errorf("capability %s = %v, want true", name, caps[name])
		}
	}
	sync, ok := caps["textDocumentSync"].(map[string]any)
	if !ok || sync["openClose"] != true || sync["change"] != float64(1) {
		t.Errorf("textDocumentSync = %v, want full documents with openClose", caps["textDocumentSync"])
	}
	completion, ok := caps["completionProvider"].(map[string]any)
	if !ok {
		t.Fatalf("completionProvider = %v, want an object", caps["completionProvider"])
	}
	triggers, _ := completion["triggerCharacters"].([]any)
	if len(triggers) != 1 || triggers[0] != "." {
		t.Errorf("trigger characters = %v, want the dot", completion["triggerCharacters"])
	}
	actions, ok := caps["codeActionProvider"].(map[string]any)
	if !ok {
		t.Fatalf("codeActionProvider = %v, want an object", caps["codeActionProvider"])
	}
	kinds, _ := actions["codeActionKinds"].([]any)
	if len(kinds) != 1 || kinds[0] != "quickfix" {
		t.Errorf("code action kinds = %v, want quickfix", actions["codeActionKinds"])
	}
	info, ok := result["serverInfo"].(map[string]any)
	if !ok || info["name"] != "wasbas-lsp" || info["version"] != Version {
		t.Errorf("serverInfo = %v, want wasbas-lsp %s", result["serverInfo"], Version)
	}
}

func TestServerUnknownMethodAndShutdown(t *testing.T) {
	s := newSession(t)
	s.initialize("")
	id := s.request("textDocument/signatureHelp", position("file:///workspace/main.bas", 0, 0))
	if got := s.errorCode(id); got != codeMethodNotFound {
		t.Errorf("error code = %d, want %d", got, codeMethodNotFound)
	}
	if got := s.result(s.request("shutdown", nil)); got != nil {
		t.Errorf("shutdown result = %v, want null", got)
	}
	id = s.request("textDocument/hover", position("file:///workspace/main.bas", 0, 0))
	if got := s.errorCode(id); got != codeInvalidRequest {
		t.Errorf("error code after shutdown = %d, want %d", got, codeInvalidRequest)
	}
}

// After shutdown the session is over: initialize is refused as well, and a
// notification changes nothing.
func TestServerRefusesInitializeAfterShutdown(t *testing.T) {
	s := newSession(t)
	s.initialize("")
	if got := s.result(s.request("shutdown", nil)); got != nil {
		t.Errorf("shutdown result = %v, want null", got)
	}
	id := s.request("initialize", map[string]any{"capabilities": map[string]any{}})
	if got := s.errorCode(id); got != codeInvalidRequest {
		t.Errorf("error code of initialize after shutdown = %d, want %d", got, codeInvalidRequest)
	}
	s.open("file:///workspace/main.bas", "Print missing\n")
	for _, msg := range s.notifications(500 * time.Millisecond) {
		if msg["method"] == "textDocument/publishDiagnostics" {
			t.Errorf("a notification after shutdown was answered: %v", msg)
		}
	}
	s.notify("exit", nil)
	if err := s.wait(); err != nil {
		t.Errorf("Serve() = %v, want nil", err)
	}
}

func TestServerDiagnosticsLifecycle(t *testing.T) {
	root := t.TempDir()
	s := newSession(t)
	s.initialize(root)
	uri := uriFromPath(filepath.Join(root, "main.bas"))
	s.open(uri, "Dim total As Integer\ntotal = missing\n")

	params := s.diagnostics(uri)
	if params["version"] != float64(1) {
		t.Errorf("version = %v, want 1", params["version"])
	}
	items := diagnosticItems(t, params)
	item, ok := findItem(items, "WB2001")
	if !ok {
		t.Fatalf("diagnostics = %+v, want WB2001", items)
	}
	if item["source"] != sourceName || item["severity"] != float64(1) {
		t.Errorf("diagnostic = %+v, want an error of %s", item, sourceName)
	}
	if line, char := itemStart(t, item); line != 1 || char != 8 {
		t.Errorf("diagnostic position = %d:%d, want 1:8", line, char)
	}

	s.change(uri, 2, map[string]any{"text": totalSrc})
	params = s.diagnostics(uri)
	if params["version"] != float64(2) {
		t.Errorf("version = %v, want 2", params["version"])
	}
	if items := diagnosticItems(t, params); len(items) != 0 {
		t.Errorf("diagnostics = %+v, want none", items)
	}

	s.notify("textDocument/didClose", textDocument(uri))
	if items := diagnosticItems(t, s.diagnostics(uri)); len(items) != 0 {
		t.Errorf("diagnostics after close = %+v, want none", items)
	}
}

func TestServerIncrementalChange(t *testing.T) {
	root := t.TempDir()
	s := newSession(t)
	s.initialize(root)
	uri := uriFromPath(filepath.Join(root, "main.bas"))
	s.open(uri, totalSrc)
	if items := diagnosticItems(t, s.diagnostics(uri)); len(items) != 0 {
		t.Fatalf("diagnostics = %+v, want none", items)
	}

	// "Print total" becomes "Print missing".
	s.change(uri, 2, map[string]any{
		"range": map[string]any{
			"start": map[string]any{"line": 2, "character": 6},
			"end":   map[string]any{"line": 2, "character": 11},
		},
		"text": "missing",
	})
	items := diagnosticItems(t, s.diagnostics(uri))
	item, ok := findItem(items, "WB2001")
	if !ok {
		t.Fatalf("diagnostics = %+v, want WB2001", items)
	}
	if line, char := itemStart(t, item); line != 2 || char != 6 {
		t.Errorf("diagnostic position = %d:%d, want 2:6", line, char)
	}
}

func TestServerRequests(t *testing.T) {
	root := t.TempDir()
	s := newSession(t)
	s.initialize(root)
	uri := uriFromPath(filepath.Join(root, "main.bas"))
	s.open(uri, totalSrc)
	s.diagnostics(uri)

	hover, ok := s.result(s.request("textDocument/hover", position(uri, 2, 8))).(map[string]any)
	if !ok {
		t.Fatal("hover result is not an object")
	}
	contents, _ := hover["contents"].(map[string]any)
	value, _ := contents["value"].(string)
	if contents["kind"] != "markdown" || !strings.Contains(value, "total") {
		t.Errorf("hover = %v, want the declaration of total", hover)
	}

	completion, ok := s.result(s.request("textDocument/completion", position(uri, 2, 8))).(map[string]any)
	if !ok {
		t.Fatal("completion result is not an object")
	}
	labels := map[string]bool{}
	if items, isList := completion["items"].([]any); isList {
		for _, item := range items {
			if m, isObject := item.(map[string]any); isObject {
				if label, isString := m["label"].(string); isString {
					labels[label] = true
				}
			}
		}
	}
	if !labels["total"] {
		t.Errorf("completion labels = %v, want total", labels)
	}

	definition, ok := s.result(s.request("textDocument/definition", position(uri, 2, 8))).(map[string]any)
	if !ok || definition["uri"] != uri {
		t.Fatalf("definition = %v, want a location in %s", definition, uri)
	}
	start, _ := definition["range"].(map[string]any)["start"].(map[string]any)
	if start["line"] != float64(0) || start["character"] != float64(4) {
		t.Errorf("definition start = %v, want 0:4", start)
	}

	refs, ok := s.result(s.request("textDocument/references", map[string]any{
		"textDocument": map[string]any{"uri": uri},
		"position":     map[string]any{"line": 0, "character": 5},
		"context":      map[string]any{"includeDeclaration": true},
	})).([]any)
	if !ok || len(refs) != 3 {
		t.Errorf("references = %v, want the declaration and two uses", refs)
	}

	symbols, ok := s.result(s.request("textDocument/documentSymbol", textDocument(uri))).([]any)
	if !ok || len(symbols) != 1 {
		t.Fatalf("document symbols = %v, want one", symbols)
	}
	if name, _ := symbols[0].(map[string]any)["name"].(string); name != "total" {
		t.Errorf("document symbol = %v, want total", symbols[0])
	}

	if got := s.result(s.request("textDocument/hover", position("file:///workspace/other.bas", 0, 0))); got != nil {
		t.Errorf("hover of a document that is not open = %v, want null", got)
	}
	if got := s.result(s.request("textDocument/hover", position(uri, 1, 6))); got != nil {
		t.Errorf("hover of an operator = %v, want null", got)
	}
}

func TestServerFormattingAndCodeAction(t *testing.T) {
	root := t.TempDir()
	s := newSession(t)
	s.initialize(root)
	uri := uriFromPath(filepath.Join(root, "main.bas"))
	src := "dim total as integer\ntotal = 1\nprint total\n"
	s.open(uri, src)
	s.diagnostics(uri)

	edits, ok := s.result(s.request("textDocument/formatting", map[string]any{
		"textDocument": map[string]any{"uri": uri},
		"options":      map[string]any{"tabSize": 4, "insertSpaces": true},
	})).([]any)
	if !ok || len(edits) != 1 {
		t.Fatalf("formatting edits = %v, want one", edits)
	}
	edit, _ := edits[0].(map[string]any)
	if want := format.Source("main.bas", src).Text; edit["newText"] != want {
		t.Errorf("new text = %v, want %q", edit["newText"], want)
	}

	fixRange := map[string]any{
		"start": map[string]any{"line": 1, "character": 0},
		"end":   map[string]any{"line": 1, "character": 5},
	}
	actions, ok := s.result(s.request("textDocument/codeAction", map[string]any{
		"textDocument": map[string]any{"uri": uri},
		"range":        fixRange,
		"context": map[string]any{
			"diagnostics": []any{map[string]any{
				"range": fixRange, "code": "WB2001", "source": sourceName, "message": "'total' is not declared",
				"data": map[string]any{"fixes": []any{map[string]any{
					"title": "Declare total",
					"edits": []any{map[string]any{"uri": uri, "range": fixRange, "newText": "Dim total As Integer"}},
				}}},
			}},
			"only": []any{"quickfix"},
		},
	})).([]any)
	if !ok || len(actions) != 1 {
		t.Fatalf("code actions = %v, want one", actions)
	}
	action, _ := actions[0].(map[string]any)
	if action["title"] != "Declare total" || action["kind"] != "quickfix" {
		t.Errorf("code action = %v, want the quick fix", action)
	}
	changes, _ := action["edit"].(map[string]any)["changes"].(map[string]any)
	fileEdits, _ := changes[uri].([]any)
	if len(fileEdits) != 1 {
		t.Fatalf("code action edits = %v, want one edit in %s", changes, uri)
	}
	if got, _ := fileEdits[0].(map[string]any)["newText"].(string); got != "Dim total As Integer" {
		t.Errorf("code action edit = %v, want the declaration", fileEdits[0])
	}

	// The compiler offers no fixes for its own findings: the answer is empty.
	empty, ok := s.result(s.request("textDocument/codeAction", map[string]any{
		"textDocument": map[string]any{"uri": uri},
		"range":        fixRange,
		"context":      map[string]any{"diagnostics": []any{}},
	})).([]any)
	if !ok || len(empty) != 0 {
		t.Errorf("code actions without diagnostics = %v, want none", empty)
	}
}

func TestServerAnswersBeforeTheNextAnalysis(t *testing.T) {
	root := t.TempDir()
	s := newSession(t)
	s.initialize(root)
	uri := uriFromPath(filepath.Join(root, "main.bas"))
	s.open(uri, totalSrc)
	s.diagnostics(uri)

	s.change(uri, 2, map[string]any{"text": "Dim other As Integer\nPrint other\n"})
	hover, ok := s.result(s.request("textDocument/hover", position(uri, 1, 8))).(map[string]any)
	if !ok {
		t.Fatal("hover result is not an object")
	}
	contents, _ := hover["contents"].(map[string]any)
	value, _ := contents["value"].(string)
	if !strings.Contains(value, "other") {
		t.Errorf("hover = %q, want the new declaration", value)
	}
}

func TestServerChecksUnimportedDocument(t *testing.T) {
	root := t.TempDir()
	writeSource(t, root, "main.bas", "Print 1\n")
	s := newSession(t)
	s.initialize(root)
	uri := uriFromPath(filepath.Join(root, "notes.bas"))
	s.open(uri, "Print missing\n")
	items := diagnosticItems(t, s.diagnostics(uri))
	if _, ok := findItem(items, "WB2001"); !ok {
		t.Fatalf("diagnostics = %+v, want WB2001 for the document no module imports", items)
	}
}

// A document no module imports is checked beside the project: the project file
// keeps its own findings instead of being cleared.
func TestServerKeepsProjectFindingsBesideUnimportedDocument(t *testing.T) {
	root := t.TempDir()
	writeSource(t, root, "main.bas", "Dim total As Integer\ntotal = missing\n")
	s := newSession(t)
	s.initialize(root)
	mainURI := uriFromPath(filepath.Join(root, "main.bas"))
	notesURI := uriFromPath(filepath.Join(root, "notes.bas"))
	s.open(notesURI, "Print missing\n")

	var notes, main []map[string]any
	for _, msg := range s.notifications(2 * time.Second) {
		if msg["method"] != "textDocument/publishDiagnostics" {
			continue
		}
		params, ok := msg["params"].(map[string]any)
		if !ok {
			continue
		}
		switch params["uri"] {
		case notesURI:
			notes = diagnosticItems(t, params)
		case mainURI:
			main = diagnosticItems(t, params)
			if len(main) == 0 {
				t.Error("the project file was cleared while an unimported document is open")
			}
		}
	}
	if _, ok := findItem(notes, "WB2001"); !ok {
		t.Fatalf("diagnostics of the unimported document = %+v, want WB2001", notes)
	}
	if _, ok := findItem(main, "WB2001"); !ok {
		t.Errorf("diagnostics of the project file = %+v, want WB2001", main)
	}
	// Both checks answer requests: the project file from the project, the
	// unimported document from its own check.
	symbols, ok := s.result(s.request("textDocument/documentSymbol", textDocument(mainURI))).([]any)
	if !ok || len(symbols) != 1 {
		t.Errorf("document symbols of the project file = %v, want one", symbols)
	}
	symbols, ok = s.result(s.request("textDocument/documentSymbol", textDocument(notesURI))).([]any)
	if !ok || len(symbols) != 0 {
		t.Errorf("document symbols of the unimported document = %v, want none", symbols)
	}
}

func TestServerWithoutWorkspaceRoot(t *testing.T) {
	s := newSession(t)
	s.initialize("")
	uri := "file:///workspace/main.bas"
	s.open(uri, "Dim total As Integer\ntotal = missing\n")
	items := diagnosticItems(t, s.diagnostics(uri))
	if _, ok := findItem(items, "WB2001"); !ok {
		t.Fatalf("diagnostics = %+v, want WB2001", items)
	}
}

func TestServerPublishesProjectFiles(t *testing.T) {
	root := t.TempDir()
	writeSource(t, root, "main.bas", "Dim total As Integer\ntotal = missing\n")
	writeSource(t, root, "util.bas", "Print 1\n")
	s := newSession(t)
	id := s.request("initialize", map[string]any{
		"workspaceFolders": []any{map[string]any{"uri": uriFromPath(root), "name": "workspace"}},
	})
	s.result(id)
	s.notify("initialized", map[string]any{})

	uri := uriFromPath(filepath.Join(root, "main.bas"))
	items := diagnosticItems(t, s.diagnostics(uri))
	if _, ok := findItem(items, "WB2001"); !ok {
		t.Fatalf("diagnostics of the file on disk = %+v, want WB2001", items)
	}
	symbols, ok := s.result(s.request("textDocument/documentSymbol", textDocument(uri))).([]any)
	if !ok || len(symbols) != 1 {
		t.Errorf("document symbols of the file on disk = %v, want one", symbols)
	}
}

func TestServerInvalidJSON(t *testing.T) {
	s := newSession(t)
	s.sendRaw("{bad")
	msg := s.next()
	rpcErr, ok := msg["error"].(map[string]any)
	if !ok || int(rpcErr["code"].(float64)) != codeParseError {
		t.Fatalf("response = %v, want a parse error", msg)
	}
	if msg["id"] != nil {
		t.Errorf("id = %v, want null", msg["id"])
	}
	s.initialize("")
}

func TestServerStopsOnExit(t *testing.T) {
	s := newSession(t)
	s.initialize("")
	s.notify("exit", nil)
	if err := s.wait(); err != nil {
		t.Errorf("Serve() = %v, want nil", err)
	}
}

func TestServerStopsOnEOF(t *testing.T) {
	s := newSession(t)
	s.initialize("")
	_ = s.in.Close()
	if err := s.wait(); err != nil {
		t.Errorf("Serve() = %v, want nil", err)
	}
}
