package ui

import (
	"strings"
	"testing"
)

// What goes along with every message to Aura. Its texts are measured and looked through before they go, see
// aura-context-model.test.cjs and TestCodeStudioAuraContextBrowser.
func TestCodeStudioAgentContextIncludesCurrentContent(t *testing.T) {
	t.Parallel()

	js := readDesktopAssetText(t, "js/desktop/apps/code-studio.js")
	for _, want := range []string{
		"const secret = !!tab && [content, selection ? selection.text : ''].some(text => holdsCredentials(tab.path, text));",
		"const fileText = tab && !selection && !secret ? AURA_CONTEXT.firstBytes(content, ROOM.file) : '';",
		"const selected = selection && !secret ? AURA_CONTEXT.firstBytes(selection.text, ROOM.selection) : '';",
		"current_content: fileText,",
		"selected_text: selected,",
		"const context = { ...along.context, conversation_id: id, mode, ...(running.checkpointId && { checkpoint_id: running.checkpointId }) };",
	} {
		if !strings.Contains(js, want) {
			t.Fatalf("Code Studio agent context missing marker %q", want)
		}
	}
}
