package ui

import (
	"strings"
	"testing"
)

func TestCodeStudioAgentContextIncludesCurrentContent(t *testing.T) {
	t.Parallel()

	js := readDesktopAssetText(t, "js/desktop/apps/code-studio.js")
	for _, want := range []string{
		"const content = tab ? editorValue(tab) : '';",
		"current_content: selection.text || hidden ? '' : content,",
		"selected_text: hidden ? '' : selection.text,",
	} {
		if !strings.Contains(js, want) {
			t.Fatalf("Code Studio agent context missing marker %q", want)
		}
	}
}
