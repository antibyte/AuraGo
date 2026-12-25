package tools

import (
	"strings"
	"testing"
)

func TestFileTextEdit(t *testing.T) {
	const text = "Print 1\nPrint 2\nPrint 1"
	read, err := ReadTextLines(text, 2, 2, true)
	hash := hashLineContent("Print 2")
	if err != nil || read != "2#"+hash+":Print 2\n" {
		t.Fatalf("range %q, %v", read, err)
	}
	for _, tc := range []struct {
		edit FileTextEdit
		want string
	}{
		{FileTextEdit{Operation: "str_replace", Old: "Print 1", New: "Print 4"}, ""},
		{FileTextEdit{Operation: "str_replace_all", Old: "Print 1", New: "Print 4"}, "Print 4\nPrint 2\nPrint 4"},
		{FileTextEdit{Operation: "str_replace_all", Old: "i", New: strings.Repeat("X", 32)}, ""},
		{FileTextEdit{Operation: "hashline_replace", Old: "Print", New: "Show", AnchorLine: 2, AnchorHash: hash}, "Print 1\nShow 2\nPrint 1"},
		{FileTextEdit{Operation: "hashline_replace", Old: "Print", New: "Show", AnchorLine: 1, AnchorHash: hash}, ""},
		{FileTextEdit{Operation: "hashline_insert_before", Marker: "Print", Content: "' ok", AnchorLine: 2, AnchorHash: hash}, "Print 1\n' ok\nPrint 2\nPrint 1"},
		{FileTextEdit{Operation: "hashline_insert_after", Marker: "Print", Content: "' ok", AnchorLine: 2, AnchorHash: hash}, "Print 1\nPrint 2\n' ok\nPrint 1"},
		{FileTextEdit{Operation: "hashline_delete", StartLine: 2, EndLine: 3, AnchorLine: 2, AnchorHash: hash}, "Print 1"},
		{FileTextEdit{Operation: "hashline_delete", StartLine: 1, EndLine: 1, AnchorLine: 2, AnchorHash: hash}, ""},
		{FileTextEdit{Operation: "apply_patch", Content: "bad"}, ""},
		{FileTextEdit{Operation: "str_replace_glob", Old: "1", New: "2"}, ""},
	} {
		next, result := tc.edit.Apply(text, 32)
		if (result.Status == "success") != (tc.want != "") || next != tc.want {
			t.Errorf("%s: %q %+v", tc.edit.Operation, next, result)
		}
	}
}
