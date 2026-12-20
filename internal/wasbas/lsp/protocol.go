// Package lsp is the WasBas language server. It speaks JSON-RPC 2.0 over a
// byte stream with the Language Server Protocol base protocol (Content-Length
// headers) and answers with what the WasBas compiler packages already own: the
// diagnostics and the symbol index of compiler.Check, the builtin registry, the
// language reference and format.Source. It adds no dependency of its own.
//
// The server runs as a child process of an editor (cmd/wasbas-lsp): stdin
// carries the client's messages, stdout the answers, stderr the log. It never
// writes document text to the log.
package lsp

import (
	"bufio"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"strconv"
	"strings"
)

// Version is the server version reported in the initialize result.
const Version = "1.0.0"

// sourceName is the LSP diagnostic source of every WasBas finding.
const sourceName = "wasbas"

const (
	// maxHeaderBytes bounds the header block of one message.
	maxHeaderBytes = 8 << 10
	// maxMessageBytes bounds the body of one message.
	maxMessageBytes = 32 << 20
	// readBuffer is larger than the header limit, so a header line that fits
	// the limit always fits the read buffer.
	readBuffer = 64 << 10
)

// JSON-RPC error codes.
const (
	codeParseError     = -32700
	codeInvalidRequest = -32600
	codeMethodNotFound = -32601
	codeInvalidParams  = -32602
	codeInternalError  = -32603
	codeNotInitialized = -32002
)

// readMessage reads one base-protocol message: header lines up to an empty
// line (at most maxHeaderBytes bytes in total), then exactly Content-Length
// body bytes (at most maxMessageBytes). It returns io.EOF only when the stream
// ends between two messages. r must buffer at least readBuffer bytes.
func readMessage(r *bufio.Reader) ([]byte, error) {
	length := -1
	header := 0
	for {
		line, err := r.ReadSlice('\n')
		header += len(line)
		if errors.Is(err, bufio.ErrBufferFull) || header > maxHeaderBytes {
			return nil, fmt.Errorf("lsp: header exceeds %d bytes", maxHeaderBytes)
		}
		if err != nil {
			if errors.Is(err, io.EOF) && header > 0 {
				return nil, io.ErrUnexpectedEOF
			}
			return nil, fmt.Errorf("lsp: read header: %w", err)
		}
		text := strings.TrimRight(string(line), "\r\n")
		if text == "" {
			break
		}
		name, value, found := strings.Cut(text, ":")
		if !found {
			return nil, fmt.Errorf("lsp: malformed header %q", text)
		}
		if !strings.EqualFold(strings.TrimSpace(name), "Content-Length") {
			continue
		}
		n, err := strconv.Atoi(strings.TrimSpace(value))
		if err != nil || n < 0 {
			return nil, fmt.Errorf("lsp: invalid Content-Length %q", strings.TrimSpace(value))
		}
		if n > maxMessageBytes {
			return nil, fmt.Errorf("lsp: message exceeds %d bytes", maxMessageBytes)
		}
		length = n
	}
	if length < 0 {
		return nil, errors.New("lsp: message has no Content-Length")
	}
	body := make([]byte, length)
	if _, err := io.ReadFull(r, body); err != nil {
		if errors.Is(err, io.EOF) {
			return nil, io.ErrUnexpectedEOF
		}
		return nil, fmt.Errorf("lsp: read body: %w", err)
	}
	return body, nil
}

// writeMessage writes body with its Content-Length header in one write.
func writeMessage(w io.Writer, body []byte) error {
	frame := make([]byte, 0, len(body)+32)
	frame = append(frame, "Content-Length: "...)
	frame = strconv.AppendInt(frame, int64(len(body)), 10)
	frame = append(frame, "\r\n\r\n"...)
	frame = append(frame, body...)
	if _, err := w.Write(frame); err != nil {
		return fmt.Errorf("lsp: write message: %w", err)
	}
	return nil
}

// rpcError is a JSON-RPC error object.
type rpcError struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
}

// message is one incoming JSON-RPC message. A message with an id is a request
// unless it carries a method, and a notification without one.
type message struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id"`
	Method  string          `json:"method"`
	Params  json.RawMessage `json:"params"`
}

// response is one outgoing answer. Result is always present: a null result is
// the JSON literal null, not a missing member.
type response struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id"`
	Result  json.RawMessage `json:"result,omitempty"`
	Error   *rpcError       `json:"error,omitempty"`
}

// notification is one outgoing notification.
type notification struct {
	JSONRPC string `json:"jsonrpc"`
	Method  string `json:"method"`
	Params  any    `json:"params"`
}

// Location is an LSP location.
type Location struct {
	URI   string `json:"uri"`
	Range Range  `json:"range"`
}

// TextEdit replaces Range with NewText.
type TextEdit struct {
	Range   Range  `json:"range"`
	NewText string `json:"newText"`
}

// WorkspaceEdit is a set of edits per document URI.
type WorkspaceEdit struct {
	Changes map[string][]TextEdit `json:"changes,omitempty"`
}

// DiagnosticRelatedInformation points at another location ("declared here").
type DiagnosticRelatedInformation struct {
	Location Location `json:"location"`
	Message  string   `json:"message"`
}

// Diagnostic is one published finding. Data carries the quick fixes of the
// finding, so textDocument/codeAction needs no second analysis.
type Diagnostic struct {
	Range              Range                          `json:"range"`
	Severity           int                            `json:"severity,omitempty"`
	Code               string                         `json:"code,omitempty"`
	Source             string                         `json:"source,omitempty"`
	Message            string                         `json:"message"`
	RelatedInformation []DiagnosticRelatedInformation `json:"relatedInformation,omitempty"`
	Data               json.RawMessage                `json:"data,omitempty"`
}

// MarkupContent is markdown or plain text.
type MarkupContent struct {
	Kind  string `json:"kind"`
	Value string `json:"value"`
}

// Hover is the answer to textDocument/hover.
type Hover struct {
	Contents MarkupContent `json:"contents"`
	Range    *Range        `json:"range,omitempty"`
}

// CompletionItem is one completion candidate.
type CompletionItem struct {
	Label         string         `json:"label"`
	Kind          int            `json:"kind,omitempty"`
	Detail        string         `json:"detail,omitempty"`
	Documentation *MarkupContent `json:"documentation,omitempty"`
	SortText      string         `json:"sortText,omitempty"`
}

// CompletionList is the answer to textDocument/completion.
type CompletionList struct {
	IsIncomplete bool             `json:"isIncomplete"`
	Items        []CompletionItem `json:"items"`
}

// DocumentSymbol is one entry of the document outline.
type DocumentSymbol struct {
	Name           string           `json:"name"`
	Detail         string           `json:"detail,omitempty"`
	Kind           int              `json:"kind"`
	Range          Range            `json:"range"`
	SelectionRange Range            `json:"selectionRange"`
	Children       []DocumentSymbol `json:"children,omitempty"`
}

// CodeAction is one quick fix.
type CodeAction struct {
	Title       string         `json:"title"`
	Kind        string         `json:"kind,omitempty"`
	Diagnostics []Diagnostic   `json:"diagnostics,omitempty"`
	IsPreferred bool           `json:"isPreferred,omitempty"`
	Edit        *WorkspaceEdit `json:"edit,omitempty"`
}

// publishDiagnosticsParams is the payload of textDocument/publishDiagnostics.
type publishDiagnosticsParams struct {
	URI         string       `json:"uri"`
	Version     *int         `json:"version,omitempty"`
	Diagnostics []Diagnostic `json:"diagnostics"`
}

// quickFixData is the diagnostic data of one finding with fixes.
type quickFixData struct {
	Fixes []quickFix `json:"fixes"`
}

// quickFix is one suggested edit set of a diagnostic.
type quickFix struct {
	Title string         `json:"title"`
	Edits []quickFixEdit `json:"edits"`
}

// quickFixEdit is one edit of a quick fix.
type quickFixEdit struct {
	URI   string `json:"uri"`
	Range Range  `json:"range"`
	Text  string `json:"newText"`
}
