package sema

import (
	"path/filepath"
	"strings"
	"testing"

	"aurago/internal/wasbas/diag"
)

// needsExpect reports the catalog codes that testdata/sema must cover: WB1xxx
// to WB4xxx, except the codes that need several files (WB2119-WB2121, WB4002,
// WB4003; tested in modules_test.go). WB5xxx and WB6xxx are tested in
// parser_test.go, sema_test.go and project_test.go; WB9xxx cannot be provoked.
func needsExpect(code diag.Code) bool {
	switch code {
	case "WB2119", "WB2120", "WB2121", "WB4002", "WB4003":
		return false
	}
	switch string(code)[:3] {
	case "WB1", "WB2", "WB3", "WB4":
		return true
	}
	return false
}

// pending lists the P4b codes whose sema expectations arrive with later tasks
// (P4b Part 0 section 10.1). B2 removes its own codes and those of Part A
// except WB4004, B3 removes WB2135 and WB2405, and A5 removes WB4004 and
// deletes the set.
var pending = map[diag.Code]bool{
	"WB1033": true, "WB1034": true, "WB2017": true, "WB2018": true, "WB2133": true,
	"WB2134": true, "WB2135": true, "WB2405": true, "WB4004": true, "WB4101": true,
	"WB4103": true, "WB4104": true, "WB4106": true, "WB4107": true, "WB4108": true,
}

// TestCoverage requires every WB1-WB4 catalog code to appear in an expectation
// of some testdata/sema program (Part 0 section 8.2), except the pending ones.
func TestCoverage(t *testing.T) {
	seen := map[diag.Code]bool{}
	for _, path := range expectFiles(t) {
		_, want := readExpects(t, path)
		for _, e := range want {
			if _, ok := diag.Lookup(e.code); !ok {
				t.Errorf("%s: unknown code %s", filepath.Base(path), e.code)
			}
			seen[e.code] = true
		}
	}
	var missing []string
	for _, e := range diag.Catalog {
		if needsExpect(e.Code) && !seen[e.Code] && !pending[e.Code] {
			missing = append(missing, string(e.Code))
		}
	}
	if len(missing) > 0 {
		t.Errorf("catalog codes without a sema expectation: %s", strings.Join(missing, " "))
	}
}
