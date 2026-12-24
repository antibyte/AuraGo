package desktop

import (
	"bytes"
	"testing"
)

func TestBuildMonolithicNasscadHTMLInlinesBundledRuntime(t *testing.T) {
	useFullAssets(t)
	indexHTML, err := bundledAppAssets.ReadFile("bundled_apps/nasscad/index.html")
	if err != nil {
		t.Fatalf("ReadFile index: %v", err)
	}
	if !bytes.Contains(indexHTML, []byte("NASSCAD V4.7.0")) {
		t.Fatal("bundled nasscad source should contain NASSCAD V4.7.0")
	}
	if !bytes.Contains(indexHTML, []byte(`margin-left:4px">V4.7.0</span>`)) {
		t.Fatal("bundled nasscad source should show NASSCAD V4.7.0 in the visible app logo")
	}
	if bytes.Contains(indexHTML, []byte("googletagmanager.com")) {
		t.Fatal("bundled nasscad source must not load web analytics")
	}
	if !nasscadExternalScriptPattern.Match(indexHTML) {
		t.Fatal("bundled nasscad source should reference the vendored runtime modules")
	}
	monolithic, err := buildMonolithicNasscadHTML(indexHTML, bundledAppAssets, "bundled_apps/nasscad")
	if err != nil {
		t.Fatalf("buildMonolithicNasscadHTML: %v", err)
	}
	if !bytesContainsNasscadMonolithMarkers(monolithic) {
		t.Fatal("monolithic nasscad html is missing required runtime markers")
	}
	if nasscadExternalScriptPattern.Match(monolithic) {
		t.Fatal("monolithic nasscad html still contains external script tags")
	}
	if len(monolithic) < len(indexHTML)+4*1024*1024 {
		t.Fatalf("monolithic nasscad html looks too small: %d bytes", len(monolithic))
	}
	// Dynamic companions are relative to the signed Desktop path. Query
	// credentials are rejected. The monolith must not depend on script.src.
	for _, marker := range []string{"function _nasCleanTriangles(", "window.NASSOpenSCAD =", "var role = 'app';", "new URL('.', document.baseURI)", "nasscad-openscad-worker.js", "nasscad-openscad-examples.js", "window.AuraNasscadEmail"} {
		if !bytes.Contains(monolithic, []byte(marker)) {
			t.Errorf("missing NASSCAD runtime marker %q", marker)
		}
	}
	for _, marker := range []string{"nasscad-analytics.js?v=", "new URL('.', document.currentScript.src)", "src=\"nasscad-core.js?v=", "new Worker('nasscad-openscad-worker.js"} {
		if bytes.Contains(monolithic, []byte(marker)) {
			t.Errorf("unsupported inlined NASSCAD reference %q", marker)
		}
	}
}
