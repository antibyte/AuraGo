// Package diag defines WasBas diagnostics, the stable code catalog and the
// runtime error messages.
package diag

import (
	"fmt"
	"slices"
	"sort"
	"strings"

	"aurago/internal/wasbas/source"
)

// Severity of a diagnostic.
type Severity int

const (
	Error   Severity = 1
	Warning Severity = 2
	Info    Severity = 3
	Hint    Severity = 4
)

// String returns "error", "warning", "info" or "hint".
func (s Severity) String() string {
	switch s {
	case Error:
		return "error"
	case Warning:
		return "warning"
	case Info:
		return "info"
	case Hint:
		return "hint"
	}
	return fmt.Sprintf("severity(%d)", int(s))
}

// Code is a stable diagnostic code such as "WB2104".
type Code string

// Diagnostic is one message. A zero Span means no location. Message is the
// catalog template rendered with Args.
type Diagnostic struct {
	Code     Code
	Severity Severity
	Span     source.Span
	Message  string
	Args     map[string]string
	Related  []Related
	Fixes    []Fix
}

// Related points at another location ("declared here").
type Related struct {
	Span    source.Span
	Message string
}

// Fix is a suggested edit set.
type Fix struct {
	Title string
	Edits []Edit
}

// Edit replaces Span with Text.
type Edit struct {
	Span source.Span
	Text string
}

// Entry is one catalog row. Template is English with {name} placeholders; Args
// lists the placeholder names in order of first appearance.
type Entry struct {
	Code     Code
	Severity Severity
	Template string
	Args     []string
}

var catalogIndex = indexCatalog()

func indexCatalog() map[Code]Entry {
	m := make(map[Code]Entry, len(Catalog))
	for _, e := range Catalog {
		m[e.Code] = e
	}
	return m
}

// Lookup returns the catalog entry of code.
func Lookup(code Code) (Entry, bool) {
	e, ok := catalogIndex[code]
	return e, ok
}

// placeholders returns the {name} placeholders of tmpl in order of first appearance.
func placeholders(tmpl string) []string {
	var names []string
	for i := 0; i < len(tmpl); i++ {
		if tmpl[i] != '{' {
			continue
		}
		j := strings.IndexByte(tmpl[i:], '}')
		if j < 0 {
			break
		}
		name := tmpl[i+1 : i+j]
		if !slices.Contains(names, name) {
			names = append(names, name)
		}
		i += j
	}
	return names
}

func render(tmpl string, args map[string]string) string {
	var b strings.Builder
	for i := 0; i < len(tmpl); i++ {
		if tmpl[i] == '{' {
			if j := strings.IndexByte(tmpl[i:], '}'); j > 0 {
				name := tmpl[i+1 : i+j]
				if v, ok := args[name]; ok {
					b.WriteString(v)
					i += j
					continue
				}
			}
		}
		b.WriteByte(tmpl[i])
	}
	return b.String()
}

// New builds a diagnostic from the catalog. kv are name/value pairs ("from", "String", "to", "Integer").
// It panics on an unknown code or a missing/extra arg name (programming error).
func New(code Code, span source.Span, kv ...string) Diagnostic {
	e, ok := Lookup(code)
	if !ok {
		panic("diag: unknown code " + string(code))
	}
	if len(kv)%2 != 0 {
		panic(fmt.Sprintf("diag: %s: odd number of name/value arguments", code))
	}
	args := make(map[string]string, len(kv)/2)
	for i := 0; i < len(kv); i += 2 {
		name := kv[i]
		if !slices.Contains(e.Args, name) {
			panic(fmt.Sprintf("diag: %s has no argument %q", code, name))
		}
		if _, dup := args[name]; dup {
			panic(fmt.Sprintf("diag: %s: argument %q given twice", code, name))
		}
		args[name] = kv[i+1]
	}
	for _, name := range e.Args {
		if _, ok := args[name]; !ok {
			panic(fmt.Sprintf("diag: %s: missing argument %q", code, name))
		}
	}
	return Diagnostic{Code: code, Severity: e.Severity, Span: span, Message: render(e.Template, args), Args: args}
}

// HasErrors reports whether any diagnostic has severity Error.
func HasErrors(ds []Diagnostic) bool {
	for _, d := range ds {
		if d.Severity == Error {
			return true
		}
	}
	return false
}

// Sort orders by file, line, col, then code (stable).
func Sort(ds []Diagnostic) {
	sort.SliceStable(ds, func(i, j int) bool {
		a, b := ds[i].Span.Start, ds[j].Span.Start
		if a.File != b.File {
			return a.File < b.File
		}
		if a.Line != b.Line {
			return a.Line < b.Line
		}
		if a.Col != b.Col {
			return a.Col < b.Col
		}
		return ds[i].Code < ds[j].Code
	})
}

// Format renders "<path>:<line>:<col>: <severity> <code>: <message>". Without a location: "<severity> <code>: <message>".
func Format(fs *source.FileSet, d Diagnostic) string {
	head := d.Severity.String() + " " + string(d.Code) + ": " + d.Message
	if !d.Span.IsValid() {
		return head
	}
	return fmt.Sprintf("%s:%d:%d: %s", fs.Path(d.Span.Start.File), d.Span.Start.Line, d.Span.Start.Col, head)
}

// JSONPos is a 1-based line and UTF-16 column.
type JSONPos struct {
	Line int `json:"line"`
	Col  int `json:"col"`
}

// JSONRange is a source range in JSON form.
type JSONRange struct {
	Start JSONPos `json:"start"`
	End   JSONPos `json:"end"`
}

// JSONRelated is Related in JSON form.
type JSONRelated struct {
	File    string    `json:"file"`
	Range   JSONRange `json:"range"`
	Message string    `json:"message"`
}

// JSONEdit is Edit in JSON form.
type JSONEdit struct {
	Range JSONRange `json:"range"`
	Text  string    `json:"text"`
}

// JSONFix is Fix in JSON form.
type JSONFix struct {
	Title string     `json:"title"`
	Edits []JSONEdit `json:"edits"`
}

// JSONDiagnostic is the wire form (spec section 4.2). Args is never null: {} when empty.
type JSONDiagnostic struct {
	Code     string            `json:"code"`
	Severity string            `json:"severity"`
	File     string            `json:"file"`
	Range    JSONRange         `json:"range"`
	Message  string            `json:"message"`
	Args     map[string]string `json:"args"`
	Related  []JSONRelated     `json:"related,omitempty"`
	Fixes    []JSONFix         `json:"fixes,omitempty"`
}

func spanFile(fs *source.FileSet, s source.Span) string {
	if !s.IsValid() {
		return ""
	}
	return fs.Path(s.Start.File)
}

// RangeJSON converts a span; no location gives 1:1-1:1, and an invalid End is replaced by Start.
func RangeJSON(s source.Span) JSONRange {
	if !s.IsValid() {
		return JSONRange{Start: JSONPos{Line: 1, Col: 1}, End: JSONPos{Line: 1, Col: 1}}
	}
	end := s.End
	if !end.IsValid() {
		end = s.Start
	}
	return JSONRange{Start: JSONPos{Line: s.Start.Line, Col: s.Start.Col}, End: JSONPos{Line: end.Line, Col: end.Col}}
}

// ToJSON converts d. No location gives file "" and range 1:1-1:1.
func ToJSON(fs *source.FileSet, d Diagnostic) JSONDiagnostic {
	args := make(map[string]string, len(d.Args))
	for k, v := range d.Args {
		args[k] = v
	}
	j := JSONDiagnostic{
		Code:     string(d.Code),
		Severity: d.Severity.String(),
		File:     spanFile(fs, d.Span),
		Range:    RangeJSON(d.Span),
		Message:  d.Message,
		Args:     args,
	}
	for _, r := range d.Related {
		j.Related = append(j.Related, JSONRelated{File: spanFile(fs, r.Span), Range: RangeJSON(r.Span), Message: r.Message})
	}
	for _, f := range d.Fixes {
		jf := JSONFix{Title: f.Title, Edits: []JSONEdit{}}
		for _, e := range f.Edits {
			jf.Edits = append(jf.Edits, JSONEdit{Range: RangeJSON(e.Span), Text: e.Text})
		}
		j.Fixes = append(j.Fixes, jf)
	}
	return j
}
