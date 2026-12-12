// Package service is the transport-neutral WasBas API behind the HTTP routes
// and the agent tool (Part 0 section 4.6). It validates requests, runs the
// compiler facade and returns JSON-ready responses whose lists are never null.
package service

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"strings"

	"aurago/internal/wasbas/compiler"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/format"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/project"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/source"
)

// File is a project file on the wire.
type File struct {
	Path string `json:"path"`
	Text string `json:"text"`
}

// RequestError is a client error (bad path, no entry, too many files, too much source).
type RequestError struct {
	Code    string // "bad_path", "no_entry", "too_many_files", "too_large", "bad_profile"
	Message string
}

// Error returns the message.
func (e *RequestError) Error() string { return e.Message }

// requestError builds a RequestError with a formatted message.
func requestError(code, msg string, args ...any) *RequestError {
	return &RequestError{Code: code, Message: fmt.Sprintf(msg, args...)}
}

// isBas reports a .bas path, ignoring case like project.FromFiles.
func isBas(name string) bool { return strings.HasSuffix(strings.ToLower(name), ".bas") }

// Project validates files and builds the project (Part 0 sections 4.6 and
// 4.7). It accepts at most project.MaxFiles+1 files. Every path must pass
// project.ValidatePath and be unique once '\' becomes '/'. The project may have
// at most project.MaxFiles .bas files, together at most project.MaxSourceBytes,
// and a manifest of at most project.MaxManifestBytes. entry "" keeps the
// resolved entry; otherwise it must name one of the .bas files. Every error is a
// *RequestError.
func Project(files []File, entry string) (*project.Project, error) {
	if len(files) > project.MaxFiles+1 {
		return nil, requestError("too_many_files", "a project has at most %d files", project.MaxFiles+1)
	}
	in := make([]project.File, 0, len(files))
	seen := make(map[string]bool, len(files))
	nBas, basBytes := 0, 0
	for _, f := range files {
		if err := project.ValidatePath(f.Path); err != nil {
			return nil, requestError("bad_path", "invalid path %q: %v", f.Path, err)
		}
		name := strings.ReplaceAll(f.Path, "\x5c", "/")
		if seen[name] {
			return nil, requestError("bad_path", "duplicate path %q", name)
		}
		seen[name] = true
		switch {
		case name == project.ManifestName:
			if len(f.Text) > project.MaxManifestBytes {
				return nil, requestError("too_large", "%s is larger than %d bytes", project.ManifestName, project.MaxManifestBytes)
			}
		case isBas(name):
			nBas++
			basBytes += len(f.Text)
		}
		in = append(in, project.File{Path: name, Text: f.Text})
	}
	if nBas > project.MaxFiles {
		return nil, requestError("too_many_files", "a project has at most %d .bas files", project.MaxFiles)
	}
	if basBytes > project.MaxSourceBytes {
		return nil, requestError("too_large", "the .bas files are larger than %d bytes together", project.MaxSourceBytes)
	}
	p := project.FromFiles(in)
	if entry != "" {
		name := strings.ReplaceAll(entry, "\x5c", "/")
		if !isBas(name) || !seen[name] {
			return nil, requestError("no_entry", "entry %q is not one of the .bas files", entry)
		}
		p.Entry = name
	}
	return p, nil
}

// CheckResponse is the result of Check. Diagnostics is never null; Index is
// null when sema did not finish.
type CheckResponse struct {
	Entry       string                `json:"entry"`
	Diagnostics []diag.JSONDiagnostic `json:"diagnostics"`
	Index       *sema.IndexJSON       `json:"index"`
}

// Check runs compiler.Check. A nil project counts as an empty one.
func Check(ctx context.Context, p *project.Project) CheckResponse {
	if p == nil {
		p = &project.Project{}
	}
	res := compiler.Check(ctx, p)
	out := CheckResponse{Entry: p.Entry, Diagnostics: jsonDiagnostics(res.FileSet, res.Diagnostics)}
	if res.Sema != nil {
		ix := res.Sema.Index.JSON(res.FileSet)
		out.Index = &ix
	}
	return out
}

// BuildResponse is the result of Build. WasmB64 is "" and DebugMap is null
// unless OK; Diagnostics, Modules and Imports are never null.
type BuildResponse struct {
	OK          bool                  `json:"ok"`
	Profile     string                `json:"profile"`
	Entry       string                `json:"entry"`
	Diagnostics []diag.JSONDiagnostic `json:"diagnostics"`
	WasmB64     string                `json:"wasm_b64"`
	DebugMap    json.RawMessage       `json:"debug_map"`
	Modules     []string              `json:"modules"`
	Imports     []string              `json:"imports"`
	Sizes       Sizes                 `json:"sizes"`
}

// Sizes is codegen.Sizes on the wire.
type Sizes struct {
	Code  int `json:"code"`
	Data  int `json:"data"`
	Total int `json:"total"`
}

// ParseProfile maps "debug", "ide" and "release" ("" gives "ide"); anything
// else is a RequestError "bad_profile".
func ParseProfile(s string) (ir.Profile, error) {
	if s == "" {
		return ir.ProfileIDERun, nil
	}
	p, err := ir.ParseProfile(s)
	if err != nil {
		return ir.ProfileNone, requestError("bad_profile", "%v", err)
	}
	return p, nil
}

// Build targets clients that did not advertise SIMD support.
func Build(ctx context.Context, p *project.Project, profile ir.Profile) BuildResponse {
	return BuildTarget(ctx, p, profile, false)
}

// BuildTarget selects the client's capabilities. OK means a module exists
// and no diagnostic is an error. A nil project counts as an empty one.
func BuildTarget(ctx context.Context, p *project.Project, profile ir.Profile, simd bool) BuildResponse {
	if p == nil {
		p = &project.Project{}
	}
	b := compiler.BuildWith(ctx, p, profile, compiler.Options{SIMD: &simd})
	out := BuildResponse{
		Profile:     b.Profile.String(),
		Entry:       p.Entry,
		Diagnostics: jsonDiagnostics(b.FileSet, b.Diagnostics),
		Modules:     append([]string{}, b.Modules...),
		Imports:     append([]string{}, b.Imports...),
		Sizes:       Sizes{Code: b.Sizes.Code, Data: b.Sizes.Data, Total: b.Sizes.Total},
	}
	if b.Wasm != nil && !diag.HasErrors(b.Diagnostics) {
		out.OK = true
		out.WasmB64 = base64.StdEncoding.EncodeToString(b.Wasm)
		out.DebugMap = json.RawMessage(b.DebugMap)
	}
	return out
}

// FormatResponse is the result of Format. Diagnostics is never null.
type FormatResponse struct {
	OK          bool                  `json:"ok"`
	Changed     bool                  `json:"changed"`
	Text        string                `json:"text"`
	Diagnostics []diag.JSONDiagnostic `json:"diagnostics"`
}

// Format runs format.Source; path "" means "main.bas".
func Format(path, text string) FormatResponse {
	if path == "" {
		path = "main.bas"
	}
	r := format.Source(path, text)
	return FormatResponse{OK: r.OK, Changed: r.Changed, Text: r.Text, Diagnostics: jsonDiagnostics(r.FileSet, r.Diagnostics)}
}

// jsonDiagnostics sorts a copy of ds (diag.Sort) and converts it with
// diag.ToJSON. The result is never nil.
func jsonDiagnostics(fs *source.FileSet, ds []diag.Diagnostic) []diag.JSONDiagnostic {
	if fs == nil {
		fs = source.NewFileSet()
	}
	sorted := append([]diag.Diagnostic(nil), ds...)
	diag.Sort(sorted)
	out := make([]diag.JSONDiagnostic, 0, len(sorted))
	for _, d := range sorted {
		out = append(out, diag.ToJSON(fs, d))
	}
	return out
}
