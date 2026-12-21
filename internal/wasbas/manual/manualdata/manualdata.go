// Package manualdata produces the two JSON documents the WasBas Handbook build
// reads from wasbas-dev (handbook Part 0 section 5.4): the language reference
// and the diagnostics list. The Go freshness test hashes the same bytes.
package manualdata

import (
	"bytes"
	"encoding/json"
	"slices"

	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/reference"
)

// RuntimeErrors lists the runtime error numbers the handbook documents, in
// ascending order. DiagnosticsJSON and the coverage test both use it.
var RuntimeErrors = []int{3, 4, 5, 6, 7, 9, 11, 13, 20, 28, 52, 53, 54, 55, 61, 62, 64, 67, 73, 80, 81, 91, 92, 93, 94, 95, 96, 1000}

// diagnosticJSON is one catalog entry of DiagnosticsJSON.
type diagnosticJSON struct {
	Code     string `json:"code"`
	Severity string `json:"severity"`
	Template string `json:"template"`
}

// runtimeJSON is one runtime error of DiagnosticsJSON.
type runtimeJSON struct {
	Number  int    `json:"number"`
	Message string `json:"message"`
}

// diagnosticsDoc is the document DiagnosticsJSON encodes.
type diagnosticsDoc struct {
	Version     int              `json:"version"`
	Diagnostics []diagnosticJSON `json:"diagnostics"`
	Runtime     []runtimeJSON    `json:"runtime"`
}

// ReferenceJSON returns a copy of the body of reference.JSON("en"), the bytes
// /api/wasbas/reference?lang=en serves (no trailing newline).
func ReferenceJSON() []byte {
	body, _ := reference.JSON("en")
	return bytes.Clone(body)
}

// DiagnosticsJSON returns {"version":1,"diagnostics":[...],"runtime":[...]}
// without a trailing newline: the diagnostic catalog in catalog order and the
// numbers of RuntimeErrors in ascending order with their English messages.
func DiagnosticsJSON() ([]byte, error) {
	doc := diagnosticsDoc{
		Version:     1,
		Diagnostics: make([]diagnosticJSON, 0, len(diag.Catalog)),
		Runtime:     make([]runtimeJSON, 0, len(RuntimeErrors)),
	}
	for _, e := range diag.Catalog {
		doc.Diagnostics = append(doc.Diagnostics, diagnosticJSON{Code: string(e.Code), Severity: e.Severity.String(), Template: e.Template})
	}
	numbers := slices.Clone(RuntimeErrors)
	slices.Sort(numbers)
	for _, n := range numbers {
		doc.Runtime = append(doc.Runtime, runtimeJSON{Number: n, Message: diag.RuntimeMessage(n)})
	}
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	if err := enc.Encode(doc); err != nil {
		return nil, err
	}
	return bytes.TrimSuffix(buf.Bytes(), []byte("\n")), nil
}
