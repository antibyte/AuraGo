package ui

import (
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
)

var nasscadExternalScriptTagPattern = regexp.MustCompile(`(?is)<script\b[^>]*\bsrc=["'][^"']+["'][^>]*>\s*</script>`)

func TestNasscadDesktopAppAssets(t *testing.T) {
	t.Parallel()

	for _, path := range []string{
		"js/desktop/apps/nasscad.js",
		"css/desktop-app-nasscad.css",
		"img/papirus/icons/nasscad.svg",
		"img/whitesur/icons/nasscad.svg",
	} {
		rawDesktopAssetText(t, path)
	}

	source := readDesktopAssetText(t, "js/desktop/apps/nasscad.js")
	for _, want := range []string{
		"Apps/nasscad/index.html", "ctx.workspaceEntry", `(?:-r[1-9][0-9]*)?`,
		"window.NasscadApp = { render, dispose }",
		"vd-nasscad-frame vd-generated-frame",
		"desktopEmbedURL",
		"makeSandboxedFrame",
		"allowSameOrigin: true",
		"desktop.nasscad_load_failed",
	} {
		if !strings.Contains(source, want) {
			t.Fatalf("nasscad app missing marker %q", want)
		}
	}
	for _, forbidden := range []string{
		"nasscad.com",
		"https://",
	} {
		if strings.Contains(source, forbidden) {
			t.Fatalf("nasscad app must not load remote URL, found %q", forbidden)
		}
	}

	loader := readEmbeddedText(t, "js/desktop/core/module-loader.js")
	if !strings.Contains(loader, "'nasscad'") || !strings.Contains(loader, "/js/desktop/apps/nasscad.js") {
		t.Fatal("module loader must register nasscad lazy assets")
	}

	routing := readDesktopAssetText(t, "js/desktop/core/menus-and-routing.js")
	for _, want := range []string{
		"appId === 'nasscad'",
		"window.NasscadApp",
		"desktopEmbedURL",
		"makeSandboxedFrame",
	} {
		if !strings.Contains(routing, want) {
			t.Fatalf("desktop routing missing nasscad marker %q", want)
		}
	}

	bundledDir := filepath.Join("..", "internal", "desktop", "bundled_apps", "nasscad")
	bundledHTML, err := os.ReadFile(filepath.Join(bundledDir, "index.html"))
	if err != nil {
		t.Fatalf("read bundled nasscad html: %v", err)
	}
	if !strings.HasSuffix(strings.TrimSpace(string(bundledHTML)), "</html>") {
		t.Fatal("bundled nasscad document is incomplete")
	}
	if !regexp.MustCompile(`(?is)<title>NASSCAD\b[^<]*</title>`).Match(bundledHTML) || !strings.Contains(string(bundledHTML), "NASSCAD V4.7.0") {
		t.Fatal("bundled nasscad source should identify itself as NASSCAD V4.7.0")
	}
	if !nasscadExternalScriptTagPattern.Match(bundledHTML) {
		t.Fatal("bundled nasscad source should reference the vendored runtime modules")
	}
	if info, err := os.Stat(filepath.Join(bundledDir, "opencascade.wasm.wasm")); err != nil || info.Size() != 65_864_037 {
		t.Fatalf("bundled nasscad OCCT kernel missing or invalid: info=%v err=%v", info, err)
	}
}
