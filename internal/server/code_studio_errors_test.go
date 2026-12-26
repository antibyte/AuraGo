package server

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"go/ast"
	"go/parser"
	"go/token"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
)

// The previews write their own pages and keep their own answers.
const codeStudioOwnAnswers = "code_studio_preview.go"

// Nobody has to remember that an error needs a code: jsonError has none, and an answer that
// is put together by hand names both.
func TestCodeStudioSourcesWriteNoErrorWithoutACode(t *testing.T) {
	sources, err := filepath.Glob("code_studio_*.go")
	if err != nil || len(sources) < 50 {
		t.Fatalf("%d sources, %v", len(sources), err)
	}
	for _, source := range sources {
		if strings.HasSuffix(source, "_test.go") || source == codeStudioOwnAnswers {
			continue
		}
		files := token.NewFileSet()
		parsed, err := parser.ParseFile(files, source, nil, 0)
		if err != nil {
			t.Fatal(err)
		}
		ast.Inspect(parsed, func(node ast.Node) bool {
			switch node := node.(type) {
			case *ast.CallExpr:
				name := ""
				switch called := node.Fun.(type) {
				case *ast.Ident:
					name = called.Name
				case *ast.SelectorExpr:
					if of, ok := called.X.(*ast.Ident); ok {
						name = of.Name + "." + called.Sel.Name
					}
				}
				if name == "jsonError" || name == "http.Error" {
					t.Errorf("%s: %s has no code", files.Position(node.Pos()), name)
				}
			case *ast.CompositeLit:
				keys := map[string]bool{}
				for _, element := range node.Elts {
					if pair, ok := element.(*ast.KeyValueExpr); ok {
						if key, ok := pair.Key.(*ast.BasicLit); ok {
							_, nested := pair.Value.(*ast.CompositeLit) // the error of another protocol
							keys[key.Value] = !nested
						}
					}
				}
				if keys[`"error"`] && !keys[`"code"`] {
					t.Errorf("%s: this answer has an error and no code", files.Position(node.Pos()))
				}
			}
			return true
		})
	}
}

// Every route is asked with every method, a body that is no JSON and a path out of the
// workspace, while Docker does not answer.
func TestCodeStudioRoutesAnswerErrorsWithACode(t *testing.T) {
	s := testCodeStudioServerWithDockerHost(t, 1, "tcp://127.0.0.1:1")
	if err := s.DesktopService.Init(t.Context()); err != nil {
		t.Fatal(err)
	}
	mux := http.NewServeMux()
	registerCodeStudioRoutes(mux, s)
	routes := map[string]bool{}
	for _, source := range []string{"code_studio_handlers.go", "code_studio_workspace_handlers.go"} {
		text, err := os.ReadFile(source)
		if err != nil {
			t.Fatal(err)
		}
		for _, found := range regexp.MustCompile(`mux\.HandleFunc\("(/api/code-studio/[^"]+)"`).FindAllSubmatch(text, -1) {
			routes[string(found[1])] = true
		}
	}
	if len(routes) < 60 {
		t.Fatalf("only %d routes", len(routes))
	}
	errorsSeen := 0
	for route := range routes {
		path := strings.NewReplacer("{id}", "none", "{port}", "5173").Replace(route)
		for _, method := range []string{http.MethodGet, http.MethodPost, http.MethodPut, http.MethodPatch, http.MethodDelete} {
			for _, query := range []string{"", "?path=../../etc/passwd"} {
				r := httptest.NewRequest(method, path+query, strings.NewReader("{"))
				r.Header.Set("Origin", "http://"+r.Host)
				rec := httptest.NewRecorder()
				mux.ServeHTTP(rec, r)
				if rec.Code < http.StatusBadRequest {
					continue
				}
				errorsSeen++
				var answer map[string]any
				if err := json.Unmarshal(rec.Body.Bytes(), &answer); err != nil || !hasCodeStudioCode(answer) {
					t.Errorf("%s %s = %d %s", method, path+query, rec.Code, rec.Body)
				}
			}
		}
	}
	if errorsSeen < len(routes)*3 {
		t.Fatalf("only %d errors of %d routes", errorsSeen, len(routes))
	}
}

func hasCodeStudioCode(answer map[string]any) bool {
	code, _ := answer["code"].(string)
	sentence, _ := answer["error"].(string)
	return regexp.MustCompile(`^[a-z][a-z0-9_]+$`).MatchString(code) && sentence != ""
}

func TestCodeStudioAnswerTo(t *testing.T) {
	rejected := func(text string) error { return codeStudioProbeRejection{message: text} }
	for _, tc := range []struct {
		err    error
		status int
		code   string
	}{
		{codeStudioBadRequest("[Errno 2] No such file or directory: 'a.txt'"), 404, "file_not_found"},
		{rejected("no such file or directory"), 404, "file_not_found"},
		{codeStudioBadRequest("[Errno 20] Not a directory: 'link'"), 404, "file_not_found"},
		{codeStudioBadRequest("[Errno 40] Too many levels of symbolic links: 'link'"), 404, "file_not_found"},
		{codeStudioBadRequest("/workspace/a: permission denied"), 400, "permission_denied"},
		{codeStudioBadRequest("[Errno 1] Operation not permitted"), 400, "permission_denied"},
		{rejected("not a regular file"), 400, "not_a_file"},
		{codeStudioBadRequest("target must be a regular file, not a symlink or directory"), 400, "not_a_file"},
		{fmt.Errorf("look: %w", errCodeStudioSpecialFile), 400, "not_a_file"},
		{codeStudioBadRequest("file exceeds size limit"), 413, "file_too_large"},
		{&codeStudioStatusError{Status: 413, Message: "file exceeds configured maximum size"}, 413, "file_too_large"},
		{codeStudioBadRequest("[Errno 28] No space left on device"), 507, "disk_full"},
		{codeStudioBadRequest("[Errno 122] Disk quota exceeded"), 507, "disk_full"},
		{codeStudioBadRequest("[Errno 30] Read-only file system: 'a'"), 400, "file_system_readonly"},
		{codeStudioBadRequest("[Errno 39] Directory not empty: 'a'"), 400, "folder_not_empty"},
		{rejected("path is outside the workspace"), 400, "invalid_path"},
		{codeStudioBadRequest("cannot change workspace root"), 400, "invalid_path"},
		{codeStudioBadRequest("something else"), 400, "workspace_failed"},
		{codeStudioExistsError("file already exists"), 409, "file_exists"},
		{codeStudioOccupiedError{Type: codeStudioThingFolder}, 409, "file_exists"},
		{errCodeStudioFileMoved, 409, "file_unreadable"},
		{codeStudioUnavailableError{errors.New("docker down")}, 503, "workspace_unavailable"},
		{errors.New("dial tcp: refused"), 502, "workspace_unavailable"},
		{fmt.Errorf("exec: %w", context.DeadlineExceeded), 504, "workspace_unavailable"},
		{codeStudioUnavailableError{codeStudioInvalidRequest("Stop it.")}, 400, "invalid_request"},
	} {
		answer := codeStudioAnswerTo(tc.err)
		if answer.Status != tc.status || answer.Code != tc.code || !regexp.MustCompile(`^[A-Z].*\.$`).MatchString(answer.Message) {
			t.Errorf("%v = %d %s %q, want %d %s", tc.err, answer.Status, answer.Code, answer.Message, tc.status, tc.code)
		}
	}
}

// What a host has said can name machines and folders. The operator finds it in the log.
func TestCodeStudioErrorTextGoesToTheLog(t *testing.T) {
	var log bytes.Buffer
	before := slog.Default()
	slog.SetDefault(slog.New(slog.NewTextHandler(&log, &slog.HandlerOptions{Level: slog.LevelDebug})))
	defer slog.SetDefault(before)
	for _, err := range []error{errors.New("dial tcp build-host-7:22: refused"), codeStudioBadRequest("strange words of build-host-7"),
		codeStudioUnavailableError{errors.New("container build-host-7 is gone")}} {
		log.Reset()
		rec := httptest.NewRecorder()
		writeCodeStudioBackendError(rec, err)
		if strings.Contains(rec.Body.String(), "build-host-7") || !strings.Contains(log.String(), "build-host-7") || !strings.Contains(log.String(), "WARN") {
			t.Errorf("%v: answer %s, log %s", err, rec.Body, &log)
		}
	}
}

func TestCodeStudioSearchError(t *testing.T) {
	for output, code := range map[string]string{
		"grep: Unmatched ( or \x5c(\n":               "search_pattern_invalid",
		"grep: Invalid regular expression\n":         "search_pattern_invalid",
		"grep: Trailing backslash\n":                 "search_pattern_invalid",
		"[Errno 2] No such file or directory: 'a'\n": "file_not_found",
		"search output exceeds 16 MiB\n":             "workspace_failed",
	} {
		status := http.StatusBadRequest
		if code == "file_not_found" {
			status = http.StatusNotFound
		}
		if answer := codeStudioAnswerTo(codeStudioSearchError(output)); answer.Status != status || answer.Code != code {
			t.Errorf("%q = %d %s, want %d %s", output, answer.Status, answer.Code, status, code)
		}
	}
}

// A file can be called like a complaint. Its name decides nothing.
func TestCodeStudioNamesAreNoComplaint(t *testing.T) {
	for output, want := range map[string]string{
		"[Errno 2] No such file or directory: 'no space left'":                                 "file_not_found",
		`[Errno 13] Permission denied: "it's no such file or directory"`:                       "permission_denied",
		"[Errno 28] No space left on device: '/workspace/a' -> '/workspace/permission denied'": "disk_full",
		"/workspace/permission denied: no such file or directory":                              "file_not_found",
		"/workspace/no such file or directory: permission denied":                              "permission_denied",
		"/workspace/a: no space left: not a regular file":                                      "not_a_file",
		"it couldn't be done: No space left on device: 'permission denied'":                    "disk_full",
		"cat: can't open 'read-only file system': No such file or directory":                   "file_not_found",
		"rename 'no space left' failed in a new way":                                           "workspace_failed",
		"target must be a regular file, not a symlink or directory":                            "not_a_file",
	} {
		if got := codeStudioAnswerTo(codeStudioBadRequest(output)).Code; got != want {
			t.Errorf("%s: %s, want %s", output, got, want)
		}
	}
	for output, pattern := range map[string]bool{
		"grep: Unmatched ( or \\(\n":                         true,
		"grep: Invalid regular expression\n":                 true,
		"grep: bad regex '(': Unmatched ( or \\(\n":          true,
		"grep: ./invalid/unmatched.txt: Permission denied\n": false,
		"grep: 'unbalanced': No such file or directory\n":    false,
	} {
		if got := errors.Is(codeStudioSearchError(output), errCodeStudioSearchPattern); got != pattern {
			t.Errorf("%q blames the pattern: %v", output, got)
		}
	}
	for output, want := range map[string]string{
		"error: unable to write file 'no space left on device': Permission denied\n":                                 "permission_denied",
		"fatal: could not create work tree dir 'permission denied': No space left on device\n":                       "disk_full",
		"fatal: repository 'https://host/connection-refused/connection refused.git/' not found\n":                    "clone_not_found",
		"fatal: unable to access 'http://h/not found/': Failed to connect to h port 1: Couldn't connect to server\n": "clone_unreachable",
		"fatal: transport 'ext' not allowed\n":                                                                       "clone_protocol_refused",
		"fatal: unable to access 'https://host/not found/': Could not resolve host: host\n":                          "clone_unreachable",
	} {
		if got, _ := codeStudioCloneFailure(128, []byte(output)); got != want {
			t.Errorf("%s: %s, want %s", output, got, want)
		}
	}
}
