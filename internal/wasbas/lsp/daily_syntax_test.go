package lsp

import "testing"

func TestDailySyntaxCompletion(t *testing.T) {
	snap, doc := analyzeSource(t, "Class Box\nPublic Value As Integer\nEnd Class\nDim b As Box = New Box\nWith b\n.Value = 2\nEnd With\n")
	id := fileIDOf(t, snap, doc)
	found := false
	for _, item := range snap.scopeItems(id, "wi") {
		if item.Label == "With" {
			found = true
		}
	}
	if !found {
		t.Error("With completion missing")
	}
	for _, item := range snap.scopeItems(id, "") {
		if len(item.Label) > 0 && item.Label[0] == '@' {
			t.Errorf("internal binding exposed: %s", item.Label)
		}
	}
}
