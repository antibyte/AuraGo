package lsp

import (
	"bufio"
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"strings"
	"testing"
)

// messageReader wraps a string as the buffered reader readMessage expects.
func messageReader(s string) *bufio.Reader {
	return bufio.NewReaderSize(strings.NewReader(s), readBuffer)
}

func TestReadMessage(t *testing.T) {
	cases := []struct {
		name string
		in   string
		want string
	}{
		{"lf headers", "Content-Length: 2\n\n{}", "{}"},
		{"crlf headers", "Content-Length: 2\r\n\r\n{}", "{}"},
		{"header name case and spaces", "content-length:  2 \r\n\r\n{}", "{}"},
		{"other headers", "Content-Type: application/vscode-jsonrpc; charset=utf-8\r\nContent-Length: 2\r\n\r\n{}", "{}"},
		{"body length counts bytes", "Content-Length: 4\r\n\r\n\"ä\"", "\"ä\""},
		{"empty body", "Content-Length: 0\r\n\r\n", ""},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			body, err := readMessage(messageReader(c.in))
			if err != nil {
				t.Fatalf("readMessage() error = %v", err)
			}
			if string(body) != c.want {
				t.Errorf("body = %q, want %q", body, c.want)
			}
		})
	}
}

func TestReadMessageSequence(t *testing.T) {
	r := messageReader("Content-Length: 1\r\n\r\naContent-Length: 3\r\n\r\nbcd")
	if body, err := readMessage(r); err != nil || string(body) != "a" {
		t.Fatalf("first message = %q, %v; want \"a\"", body, err)
	}
	if body, err := readMessage(r); err != nil || string(body) != "bcd" {
		t.Fatalf("second message = %q, %v; want \"bcd\"", body, err)
	}
	if _, err := readMessage(r); !errors.Is(err, io.EOF) {
		t.Errorf("readMessage() after the last message = %v, want io.EOF", err)
	}
}

func TestReadMessageErrors(t *testing.T) {
	cases := []struct {
		name string
		in   string
		want string
	}{
		{"no content length", "Content-Type: text/plain\r\n\r\n", "no Content-Length"},
		{"malformed header", "Content-Length\r\n\r\n", "malformed header"},
		{"invalid content length", "Content-Length: many\r\n\r\n", "invalid Content-Length"},
		{"negative content length", "Content-Length: -1\r\n\r\n", "invalid Content-Length"},
		{"message too large", "Content-Length: 33554433\r\n\r\n", "message exceeds"},
		{"header too large", "X: " + strings.Repeat("a", maxHeaderBytes) + "\r\n\r\n", "header exceeds"},
		{"truncated body", "Content-Length: 5\r\n\r\nab", "unexpected EOF"},
		{"truncated header", "Content-Length: 5\r\n", "unexpected EOF"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			_, err := readMessage(messageReader(c.in))
			if err == nil || !strings.Contains(err.Error(), c.want) {
				t.Fatalf("readMessage() error = %v, want %q", err, c.want)
			}
		})
	}
	if _, err := readMessage(messageReader("")); !errors.Is(err, io.EOF) {
		t.Errorf("readMessage() at a clean end = %v, want io.EOF", err)
	}
	if _, err := readMessage(messageReader("Content-Length: 1\r\n\r\n")); !errors.Is(err, io.ErrUnexpectedEOF) {
		t.Errorf("readMessage() with a missing body = %v, want io.ErrUnexpectedEOF", err)
	}
}

func TestReadMessageRefusesLongHeaderLine(t *testing.T) {
	r := bufio.NewReaderSize(strings.NewReader("Content-Length: 2\r\n\r\n{}"), 8)
	if _, err := readMessage(r); err == nil || !strings.Contains(err.Error(), "header exceeds") {
		t.Fatalf("readMessage() error = %v, want a header limit error", err)
	}
}

func TestWriteMessage(t *testing.T) {
	var buf bytes.Buffer
	if err := writeMessage(&buf, []byte(`{"a":1}`)); err != nil {
		t.Fatalf("writeMessage() error = %v", err)
	}
	if got, want := buf.String(), "Content-Length: 7\r\n\r\n{\"a\":1}"; got != want {
		t.Errorf("frame = %q, want %q", got, want)
	}
}

func TestWriteMessageRoundTrip(t *testing.T) {
	bodies := []string{`{"a":1}`, `{"b":"ä"}`, ``}
	var buf bytes.Buffer
	for _, body := range bodies {
		if err := writeMessage(&buf, []byte(body)); err != nil {
			t.Fatalf("writeMessage(%q) error = %v", body, err)
		}
	}
	r := bufio.NewReaderSize(&buf, readBuffer)
	for _, want := range bodies {
		got, err := readMessage(r)
		if err != nil || string(got) != want {
			t.Fatalf("readMessage() = %q, %v; want %q", got, err, want)
		}
	}
	if _, err := readMessage(r); !errors.Is(err, io.EOF) {
		t.Errorf("readMessage() after the last message = %v, want io.EOF", err)
	}
}

func TestResponseEncoding(t *testing.T) {
	body, err := json.Marshal(response{JSONRPC: "2.0", ID: json.RawMessage("7"), Result: json.RawMessage("null")})
	if err != nil {
		t.Fatalf("marshal result error = %v", err)
	}
	if got, want := string(body), `{"jsonrpc":"2.0","id":7,"result":null}`; got != want {
		t.Errorf("result = %s, want %s", got, want)
	}
	body, err = json.Marshal(response{JSONRPC: "2.0", ID: json.RawMessage("7"), Error: &rpcError{Code: codeMethodNotFound, Message: "method not found"}})
	if err != nil {
		t.Fatalf("marshal error error = %v", err)
	}
	if got, want := string(body), `{"jsonrpc":"2.0","id":7,"error":{"code":-32601,"message":"method not found"}}`; got != want {
		t.Errorf("error = %s, want %s", got, want)
	}
}
