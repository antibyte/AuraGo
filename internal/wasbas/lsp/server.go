package lsp

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"sort"
	"sync"
	"time"
)

// debounce is how long the analysis waits for the edits of a burst to end.
const debounce = 150 * time.Millisecond

// Server is one language-server session: the documents the client opened, the
// last checked project and the answers to the client's requests.
type Server struct {
	in  *bufio.Reader
	out io.Writer
	log *slog.Logger

	// wmu serializes the writes to out.
	wmu sync.Mutex

	mu           sync.Mutex
	an           *analyzer
	docs         map[string]*document
	snap         *snapshot
	published    map[string]string
	lastTouched  string
	initialized  bool
	shuttingDown bool

	trigger chan struct{}
}

// NewServer returns a server that reads from in and writes to out.
func NewServer(in io.Reader, out io.Writer, logger *slog.Logger) *Server {
	if logger == nil {
		logger = slog.New(slog.NewTextHandler(io.Discard, nil))
	}
	return &Server{
		in:        bufio.NewReaderSize(in, readBuffer),
		out:       out,
		log:       logger,
		docs:      map[string]*document{},
		published: map[string]string{},
		trigger:   make(chan struct{}, 1),
	}
}

// Run serves one session until the client sends exit or closes the stream.
func Run(ctx context.Context, in io.Reader, out io.Writer, logger *slog.Logger) error {
	return NewServer(in, out, logger).Serve(ctx)
}

// Serve reads and answers the client's messages. It returns nil when the
// client ends the session (exit, or a closed stream) and an error only when a
// message cannot be read.
func (s *Server) Serve(ctx context.Context) error {
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	done := make(chan struct{})
	go func() {
		defer close(done)
		s.analyzeLoop(ctx)
	}()
	for {
		body, err := readMessage(s.in)
		if err != nil {
			if errors.Is(err, io.EOF) || errors.Is(err, io.ErrUnexpectedEOF) {
				break
			}
			cancel()
			<-done
			return err
		}
		var msg message
		if err := json.Unmarshal(body, &msg); err != nil {
			s.log.Warn("invalid message", "error", err)
			s.respondError(nil, codeParseError, "invalid JSON")
			continue
		}
		if msg.Method == "exit" {
			break
		}
		s.handle(ctx, &msg)
	}
	cancel()
	<-done
	return nil
}

// handle answers one message: a request gets a response, a notification does not.
func (s *Server) handle(ctx context.Context, msg *message) {
	if len(msg.ID) == 0 || string(msg.ID) == "null" {
		s.handleNotification(ctx, msg)
		return
	}
	result, rerr := s.handleRequest(ctx, msg)
	if rerr != nil {
		s.respondError(msg.ID, rerr.Code, rerr.Message)
		return
	}
	s.respond(msg.ID, result)
}

// handleNotification applies one notification.
func (s *Server) handleNotification(ctx context.Context, msg *message) {
	if s.isShuttingDown() {
		// The session is over: nothing is analysed or published any more.
		s.log.Debug("notification ignored after shutdown", "method", msg.Method)
		return
	}
	switch msg.Method {
	case "initialized":
		// The client is ready for notifications: check the workspace once, so
		// the findings of files that are not open reach it.
		s.log.Debug("client initialized")
		s.requestAnalysis()
	case "textDocument/didOpen":
		s.didOpen(msg.Params)
	case "textDocument/didChange":
		s.didChange(msg.Params)
	case "textDocument/didSave":
		s.didSave(msg.Params)
	case "textDocument/didClose":
		s.didClose(msg.Params)
	case "workspace/didChangeWatchedFiles":
		s.requestAnalysis()
	case "$/cancelRequest", "$/setTrace", "workspace/didChangeConfiguration", "window/workDoneProgress/cancel":
		// Nothing to do: the analysis is short and takes no configuration.
	default:
		s.log.Debug("notification ignored", "method", msg.Method)
	}
}

// handleRequest answers one request.
func (s *Server) handleRequest(ctx context.Context, msg *message) (any, *rpcError) {
	// After shutdown the session is over: only exit ends it, and no request is
	// answered any more, initialize included.
	if s.isShuttingDown() {
		return nil, &rpcError{Code: codeInvalidRequest, Message: "server is shutting down"}
	}
	if msg.Method != "initialize" && !s.isInitialized() {
		return nil, &rpcError{Code: codeNotInitialized, Message: "server not initialized"}
	}
	switch msg.Method {
	case "initialize":
		return s.initialize(msg.Params)
	case "shutdown":
		s.mu.Lock()
		s.shuttingDown = true
		s.mu.Unlock()
		return nil, nil
	case "textDocument/hover":
		return s.hover(ctx, msg.Params)
	case "textDocument/completion":
		return s.completion(ctx, msg.Params)
	case "textDocument/definition":
		return s.definition(ctx, msg.Params)
	case "textDocument/references":
		return s.references(ctx, msg.Params)
	case "textDocument/documentSymbol":
		return s.documentSymbol(ctx, msg.Params)
	case "textDocument/formatting":
		return s.formatting(msg.Params)
	case "textDocument/codeAction":
		return s.codeAction(ctx, msg.Params)
	}
	return nil, &rpcError{Code: codeMethodNotFound, Message: "method not found: " + msg.Method}
}

// ---- answers ----

// initializeParams is the part of the initialize parameters the server reads.
type initializeParams struct {
	RootURI          string `json:"rootUri"`
	RootPath         string `json:"rootPath"`
	WorkspaceFolders []struct {
		URI string `json:"uri"`
	} `json:"workspaceFolders"`
}

// initialize records the workspace root and answers with the capabilities.
func (s *Server) initialize(params json.RawMessage) (any, *rpcError) {
	var p initializeParams
	if len(params) > 0 {
		if err := json.Unmarshal(params, &p); err != nil {
			return nil, &rpcError{Code: codeInvalidParams, Message: "invalid initialize parameters"}
		}
	}
	root := ""
	if path, ok := pathFromURI(p.RootURI); ok {
		root = path
	} else {
		for _, folder := range p.WorkspaceFolders {
			if path, ok := pathFromURI(folder.URI); ok {
				root = path
				break
			}
		}
	}
	if root == "" {
		root = p.RootPath
	}
	s.mu.Lock()
	s.an = &analyzer{root: root, log: s.log}
	s.initialized = true
	s.mu.Unlock()
	s.log.Info("wasbas language server initialized", "root", root)
	return map[string]any{
		"capabilities": map[string]any{
			"textDocumentSync": map[string]any{
				"openClose": true,
				"change":    1,
				"save":      map[string]any{"includeText": false},
			},
			"completionProvider": map[string]any{
				"triggerCharacters": []string{"."},
				"resolveProvider":   false,
			},
			"hoverProvider":              true,
			"definitionProvider":         true,
			"referencesProvider":         true,
			"documentSymbolProvider":     true,
			"documentFormattingProvider": true,
			"codeActionProvider": map[string]any{
				"codeActionKinds": []string{"quickfix"},
			},
		},
		"serverInfo": map[string]any{"name": "wasbas-lsp", "version": Version},
	}, nil
}

// textDocumentParams names one document.
type textDocumentParams struct {
	TextDocument struct {
		URI string `json:"uri"`
	} `json:"textDocument"`
}

// positionParams names a position in one document.
type positionParams struct {
	TextDocument struct {
		URI string `json:"uri"`
	} `json:"textDocument"`
	Position Position `json:"position"`
}

func (s *Server) hover(ctx context.Context, params json.RawMessage) (any, *rpcError) {
	var p positionParams
	if err := json.Unmarshal(params, &p); err != nil {
		return nil, invalidParams(err)
	}
	snap, doc, ok := s.snapshotFor(ctx, p.TextDocument.URI)
	if !ok {
		return nil, nil
	}
	id, ok := snap.fileID(doc.uri)
	if !ok {
		return nil, nil
	}
	h := snap.hover(id, doc.text, offsetAt(doc.text, p.Position.Line, p.Position.Character))
	if h == nil {
		return nil, nil
	}
	return h, nil
}

func (s *Server) completion(ctx context.Context, params json.RawMessage) (any, *rpcError) {
	var p positionParams
	if err := json.Unmarshal(params, &p); err != nil {
		return nil, invalidParams(err)
	}
	snap, doc, ok := s.snapshotFor(ctx, p.TextDocument.URI)
	if !ok {
		return CompletionList{Items: []CompletionItem{}}, nil
	}
	id, ok := snap.fileID(doc.uri)
	if !ok {
		return CompletionList{Items: []CompletionItem{}}, nil
	}
	return snap.completion(id, doc.text, offsetAt(doc.text, p.Position.Line, p.Position.Character)), nil
}

func (s *Server) definition(ctx context.Context, params json.RawMessage) (any, *rpcError) {
	var p positionParams
	if err := json.Unmarshal(params, &p); err != nil {
		return nil, invalidParams(err)
	}
	snap, doc, ok := s.snapshotFor(ctx, p.TextDocument.URI)
	if !ok {
		return nil, nil
	}
	id, ok := snap.fileID(doc.uri)
	if !ok {
		return nil, nil
	}
	loc := snap.definition(id, doc.text, offsetAt(doc.text, p.Position.Line, p.Position.Character))
	if loc == nil {
		return nil, nil
	}
	return loc, nil
}

func (s *Server) references(ctx context.Context, params json.RawMessage) (any, *rpcError) {
	var p struct {
		TextDocument struct {
			URI string `json:"uri"`
		} `json:"textDocument"`
		Position Position `json:"position"`
		Context  struct {
			IncludeDeclaration bool `json:"includeDeclaration"`
		} `json:"context"`
	}
	if err := json.Unmarshal(params, &p); err != nil {
		return nil, invalidParams(err)
	}
	out := []Location{}
	snap, doc, ok := s.snapshotFor(ctx, p.TextDocument.URI)
	if !ok {
		return out, nil
	}
	id, ok := snap.fileID(doc.uri)
	if !ok {
		return out, nil
	}
	return snap.references(id, doc.text, offsetAt(doc.text, p.Position.Line, p.Position.Character), p.Context.IncludeDeclaration), nil
}

func (s *Server) documentSymbol(ctx context.Context, params json.RawMessage) (any, *rpcError) {
	var p textDocumentParams
	if err := json.Unmarshal(params, &p); err != nil {
		return nil, invalidParams(err)
	}
	out := []DocumentSymbol{}
	snap := s.snapshotOf(ctx, p.TextDocument.URI)
	if snap == nil {
		return out, nil
	}
	id, ok := snap.fileID(p.TextDocument.URI)
	if !ok {
		return out, nil
	}
	return snap.documentSymbols(id), nil
}

func (s *Server) formatting(params json.RawMessage) (any, *rpcError) {
	var p textDocumentParams
	if err := json.Unmarshal(params, &p); err != nil {
		return nil, invalidParams(err)
	}
	doc := s.document(p.TextDocument.URI)
	if doc == nil {
		return []TextEdit{}, nil
	}
	return formattingEdits(doc.path, doc.text), nil
}

func (s *Server) codeAction(ctx context.Context, params json.RawMessage) (any, *rpcError) {
	var p struct {
		TextDocument struct {
			URI string `json:"uri"`
		} `json:"textDocument"`
		Range   Range `json:"range"`
		Context struct {
			Diagnostics []Diagnostic `json:"diagnostics"`
			Only        []string     `json:"only"`
		} `json:"context"`
	}
	if err := json.Unmarshal(params, &p); err != nil {
		return nil, invalidParams(err)
	}
	out := []CodeAction{}
	snap := s.snapshotOf(ctx, p.TextDocument.URI)
	if snap == nil {
		return out, nil
	}
	return snap.codeActions(p.TextDocument.URI, p.Context.Diagnostics, p.Context.Only), nil
}

// invalidParams is the error of a request with unreadable parameters.
func invalidParams(err error) *rpcError {
	return &rpcError{Code: codeInvalidParams, Message: "invalid parameters: " + err.Error()}
}

// ---- document synchronization ----

// textDocumentItem is the payload of textDocument/didOpen.
type textDocumentItem struct {
	URI        string `json:"uri"`
	LanguageID string `json:"languageId"`
	Version    int    `json:"version"`
	Text       string `json:"text"`
}

// contentChange is one change of textDocument/didChange: a range replacement,
// or the whole text when Range is missing.
type contentChange struct {
	Range *Range `json:"range"`
	Text  string `json:"text"`
}

func (s *Server) didOpen(params json.RawMessage) {
	var p struct {
		TextDocument textDocumentItem `json:"textDocument"`
	}
	if json.Unmarshal(params, &p) != nil {
		return
	}
	path, ok := pathFromURI(p.TextDocument.URI)
	if !ok {
		s.log.Debug("didOpen without a file URI", "uri", p.TextDocument.URI)
		return
	}
	s.mu.Lock()
	s.docs[p.TextDocument.URI] = &document{uri: p.TextDocument.URI, path: path, version: p.TextDocument.Version, text: p.TextDocument.Text}
	s.lastTouched = p.TextDocument.URI
	s.mu.Unlock()
	s.requestAnalysis()
}

func (s *Server) didChange(params json.RawMessage) {
	var p struct {
		TextDocument struct {
			URI     string `json:"uri"`
			Version int    `json:"version"`
		} `json:"textDocument"`
		ContentChanges []contentChange `json:"contentChanges"`
	}
	if json.Unmarshal(params, &p) != nil {
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	doc := s.docs[p.TextDocument.URI]
	if doc == nil {
		return
	}
	text := doc.text
	for _, change := range p.ContentChanges {
		if change.Range == nil {
			text = change.Text
			continue
		}
		start := offsetAt(text, change.Range.Start.Line, change.Range.Start.Character)
		end := offsetAt(text, change.Range.End.Line, change.Range.End.Character)
		if end < start {
			start, end = end, start
		}
		text = text[:start] + change.Text + text[end:]
	}
	s.docs[doc.uri] = &document{uri: doc.uri, path: doc.path, version: p.TextDocument.Version, text: text}
	s.lastTouched = doc.uri
	s.requestAnalysis()
}

func (s *Server) didSave(params json.RawMessage) {
	var p struct {
		TextDocument struct {
			URI string `json:"uri"`
		} `json:"textDocument"`
		Text *string `json:"text"`
	}
	if json.Unmarshal(params, &p) != nil {
		return
	}
	s.mu.Lock()
	doc := s.docs[p.TextDocument.URI]
	if doc != nil {
		text := doc.text
		if p.Text != nil {
			text = *p.Text
		}
		s.docs[doc.uri] = &document{uri: doc.uri, path: doc.path, version: doc.version, text: text}
		s.lastTouched = doc.uri
	}
	s.mu.Unlock()
	s.requestAnalysis()
}

func (s *Server) didClose(params json.RawMessage) {
	var p textDocumentParams
	if json.Unmarshal(params, &p) != nil {
		return
	}
	s.mu.Lock()
	delete(s.docs, p.TextDocument.URI)
	if s.lastTouched == p.TextDocument.URI {
		s.lastTouched = ""
	}
	s.mu.Unlock()
	s.requestAnalysis()
}

// document returns a copy of the open document with the given URI, or nil.
func (s *Server) document(uri string) *document {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.docs[uri]
}

// documents returns the open documents.
func (s *Server) documents() []*document {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.documentsLocked()
}

func (s *Server) documentsLocked() []*document {
	out := make([]*document, 0, len(s.docs))
	for _, doc := range s.docs {
		out = append(out, doc)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].uri < out[j].uri })
	return out
}

func (s *Server) isInitialized() bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.initialized
}

func (s *Server) isShuttingDown() bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.shuttingDown
}

// ---- analysis and diagnostics ----

// requestAnalysis asks for a new analysis; a pending request is enough.
func (s *Server) requestAnalysis() {
	select {
	case s.trigger <- struct{}{}:
	default:
	}
}

// analyzeLoop checks the project after every burst of edits and publishes
// what changed.
func (s *Server) analyzeLoop(ctx context.Context) {
	for {
		select {
		case <-ctx.Done():
			return
		case <-s.trigger:
		}
		select {
		case <-ctx.Done():
			return
		case <-time.After(debounce):
		}
		select {
		case <-s.trigger: // edits that arrived while waiting
		default:
		}
		s.analyzeAndPublish(ctx)
	}
}

// analyzeAndPublish checks the project and publishes the findings that changed.
func (s *Server) analyzeAndPublish(ctx context.Context) {
	s.mu.Lock()
	an := s.an
	docs := s.documentsLocked()
	focus := s.focusLocked(docs)
	s.mu.Unlock()
	if an == nil {
		return
	}
	snap := an.analyze(ctx, docs, focus)
	s.mu.Lock()
	s.snap = snap
	out := s.publishLocked(snap, docs)
	s.mu.Unlock()
	for _, params := range out {
		s.sendNotification("textDocument/publishDiagnostics", params)
	}
}

// publishLocked returns the publishDiagnostics notifications for a snapshot:
// every project file whose findings changed, the alone check of a focus
// document the project does not cover, and an empty list for a file that left
// both checks. Findings without a location join the file the user touched
// last.
func (s *Server) publishLocked(snap *snapshot, docs []*document) []publishDiagnosticsParams {
	out := []publishDiagnosticsParams{}
	seen := map[string]bool{}
	emit := func(uri string, version *int, items []Diagnostic) {
		body, err := json.Marshal(items)
		if err != nil {
			s.log.Warn("encode diagnostics", "error", err)
			return
		}
		seen[uri] = true
		if s.published[uri] == string(body) {
			return
		}
		s.published[uri] = string(body)
		out = append(out, publishDiagnosticsParams{URI: uri, Version: version, Diagnostics: items})
	}
	focusURI := s.focusLocked(docs)
	global := snap.globalDiagnostics()
	if snap.solo != nil {
		global = append(global, snap.solo.globalDiagnostics()...)
	}
	for _, part := range []*snapshot{snap, snap.solo} {
		if part == nil {
			continue
		}
		for id, uri := range part.uris {
			items := part.diagnostics(id)
			var version *int
			if v, ok := part.versions[id]; ok {
				version = &v
			}
			if uri == focusURI && len(global) > 0 {
				items = append(items, global...)
			}
			emit(uri, version, items)
		}
	}
	for uri := range s.published {
		if !seen[uri] {
			delete(s.published, uri)
			out = append(out, publishDiagnosticsParams{URI: uri, Diagnostics: []Diagnostic{}})
		}
	}
	return out
}

// focusLocked returns the document that findings without a location belong
// to: the one the user touched last, else the first open document.
func (s *Server) focusLocked(docs []*document) string {
	for _, doc := range docs {
		if doc.uri == s.lastTouched {
			return doc.uri
		}
	}
	if len(docs) == 0 {
		return ""
	}
	return docs[0].uri
}

// snapshotFor returns the check and the document of a request.
func (s *Server) snapshotFor(ctx context.Context, uri string) (*snapshot, *document, bool) {
	s.mu.Lock()
	doc := s.docs[uri]
	an := s.an
	s.mu.Unlock()
	if doc == nil || an == nil {
		return nil, nil, false
	}
	snap := s.snapshotOf(ctx, uri)
	if snap == nil {
		return nil, nil, false
	}
	return snap, doc, true
}

// snapshotOf returns the check that answers a request about uri: the project,
// or the alone check of a document no module imports. It is the stored one
// while it was checked with the document's current version, otherwise an
// analysis for this request with that document as the focus. A document that
// is not open is answered from the stored snapshot.
func (s *Server) snapshotOf(ctx context.Context, uri string) *snapshot {
	s.mu.Lock()
	doc := s.docs[uri]
	snap := s.snap
	an := s.an
	s.mu.Unlock()
	if an == nil {
		return snap
	}
	if part := snap.part(uri); part != nil && (doc == nil || part.covers(doc)) {
		return part
	}
	if doc == nil {
		// No check covers a document that is not open: the callers answer from
		// what the stored snapshot holds, and nothing for a URI it lacks.
		return snap
	}
	return an.analyze(ctx, s.documents(), uri).part(uri)
}

// ---- wire ----

func (s *Server) respond(id json.RawMessage, result any) {
	body, err := json.Marshal(result)
	if err != nil {
		s.log.Error("encode result", "error", err)
		s.respondError(id, codeInternalError, "encode result")
		return
	}
	s.write(response{JSONRPC: "2.0", ID: id, Result: body})
}

func (s *Server) respondError(id json.RawMessage, code int, message string) {
	s.write(response{JSONRPC: "2.0", ID: id, Error: &rpcError{Code: code, Message: message}})
}

func (s *Server) sendNotification(method string, params any) {
	s.write(notification{JSONRPC: "2.0", Method: method, Params: params})
}

func (s *Server) write(v any) {
	body, err := json.Marshal(v)
	if err != nil {
		s.log.Error("encode message", "error", err)
		return
	}
	s.wmu.Lock()
	defer s.wmu.Unlock()
	if err := writeMessage(s.out, body); err != nil {
		s.log.Error("write message", "error", err)
	}
}
