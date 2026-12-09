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
	if pendingP4a[code] {
		return false
	}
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

// pendingP4a lists the 39 P4a codes (Part 0 section 10). Their expectation
// files arrive with later tasks; a code with an expectation passes anyway.
// Part F's last task empties the set.
var pendingP4a = map[diag.Code]bool{
	"WB1031": true, "WB1032": true,
	"WB2122": true, "WB2123": true, "WB2124": true, "WB2125": true, "WB2126": true, "WB2127": true,
	"WB2128": true, "WB2129": true, "WB2130": true, "WB2131": true, "WB2132": true,
	"WB2201": true, "WB2202": true, "WB2203": true, "WB2204": true, "WB2205": true, "WB2206": true,
	"WB2207": true, "WB2208": true, "WB2209": true, "WB2210": true, "WB2211": true, "WB2212": true,
	"WB2213": true, "WB2214": true, "WB2215": true, "WB2216": true, "WB2217": true, "WB2218": true,
	"WB2219": true, "WB2220": true,
	"WB2301": true,
	"WB2401": true, "WB2402": true, "WB2403": true, "WB2404": true,
	"WB5009": true,
}

// TestCoverage requires every WB1-WB4 catalog code to appear in an expectation
// of some testdata/sema program (Part 0 section 8.2).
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
		if needsExpect(e.Code) && !seen[e.Code] {
			missing = append(missing, string(e.Code))
		}
	}
	if len(missing) > 0 {
		t.Errorf("catalog codes without a sema expectation: %s", strings.Join(missing, " "))
	}
}
