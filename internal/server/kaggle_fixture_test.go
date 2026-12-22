package server

import (
	"regexp"
	"strings"
	"testing"

	"aurago/ui"
)

var kaggleAssetPath = regexp.MustCompile(`'(/[^']+\.(?:css|js))'`)

// kaggleAppAssets returns the style and script tags of the Kaggle app exactly as the desktop module loader
// lists them, so the browser fixtures run what the desktop runs.
func kaggleAppAssets(t *testing.T) string {
	t.Helper()
	raw, err := ui.Content.ReadFile("js/desktop/core/module-loader.js")
	if err != nil {
		t.Fatal(err)
	}
	_, entry, found := strings.Cut(strings.ReplaceAll(string(raw), "\r\n", "\n"), "\n        kaggle: {\n")
	entry, _, closed := strings.Cut(entry, "\n        },\n")
	if !found || !closed {
		t.Fatal("the module loader has no Kaggle entry")
	}
	var tags strings.Builder
	for _, match := range kaggleAssetPath.FindAllStringSubmatch(entry, -1) {
		if strings.HasSuffix(match[1], ".css") {
			tags.WriteString(`<link rel="stylesheet" href="` + match[1] + `">`)
		} else {
			tags.WriteString(`<script src="` + match[1] + `"></script>`)
		}
	}
	if !strings.Contains(tags.String(), "/js/desktop/apps/kaggle.js") {
		t.Fatal("the module loader does not load the Kaggle app")
	}
	return tags.String()
}
