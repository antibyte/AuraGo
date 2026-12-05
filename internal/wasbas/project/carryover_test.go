package project

import (
	"errors"
	"path/filepath"
	"strings"
	"testing"
)

func TestValidatePath(t *testing.T) {
	good := []string{
		"main.bas",
		"src/main.bas",
		"src\x5cmain.bas",
		"WasBas/My Game/src/main.bas",
		"lib/v1.2/util.bas",
		"wasbas.json",
		strings.Repeat("a", 236) + ".bas",
	}
	for _, p := range good {
		if err := ValidatePath(p); err != nil {
			t.Errorf("ValidatePath(%q) = %v, want nil", p, err)
		}
	}
	bad := []string{
		"",
		strings.Repeat("a", 237) + ".bas",
		"bad\xffname.bas",
		"nul\x00.bas",
		"C:/main.bas",
		"c:main.bas",
		"/main.bas",
		"\x5cmain.bas",
		"./main.bas",
		"src/./main.bas",
		"../main.bas",
		"src\x5c..\x5cmain.bas",
		"..",
		"src//main.bas",
		"src/",
		"src./main.bas",
		"src /main.bas",
		"main.bas.",
		"main.bas ",
	}
	for _, p := range bad {
		if err := ValidatePath(p); err == nil {
			t.Errorf("ValidatePath(%q) = nil, want an error", p)
		}
	}
}

func TestFromFilesDropsUnsafePaths(t *testing.T) {
	p := FromFiles([]File{
		{Path: "main.bas", Text: "Print 1\n"},
		{Path: "../escape.bas", Text: "Print 2\n"},
		{Path: "C:/abs.bas", Text: "Print 3\n"},
		{Path: "/root.bas", Text: "Print 4\n"},
		{Path: "lib//x.bas", Text: "Print 5\n"},
		{Path: "lib/util.bas", Text: "Sub U()\nEnd Sub\n"},
		{Path: "../wasbas.json", Text: `{"entry": "lib/util.bas"}`},
	})
	if got := paths(p.Files); got != "lib/util.bas main.bas" {
		t.Errorf("Files = %s, want lib/util.bas main.bas", got)
	}
	if p.Entry != "main.bas" || p.ManifestText != "" {
		t.Errorf("entry %q, manifest %q", p.Entry, p.ManifestText)
	}
}

func TestReadLimitedStopsAtLimit(t *testing.T) {
	dir := writeTree(t, map[string]string{"grown.bas": strings.Repeat("a", 100)})
	name := filepath.Join(dir, "grown.bas")
	tooLarge := errors.New("too large")
	// A limit below the file size stands in for a file that grew after the size check.
	if _, err := readLimited(name, 99, tooLarge); !errors.Is(err, tooLarge) {
		t.Fatalf("limit 99: err = %v, want the size-check error", err)
	}
	data, err := readLimited(name, 100, tooLarge)
	if err != nil || len(data) != 100 {
		t.Fatalf("limit 100: %d bytes, %v", len(data), err)
	}
}

func TestLoadSharesTheSourceBudget(t *testing.T) {
	half := strings.Repeat("a", MaxSourceBytes/2+1)
	_, err := Load(writeTree(t, map[string]string{"a.bas": half, "b.bas": half}))
	if err == nil || !strings.Contains(err.Error(), "sources too large") {
		t.Fatalf("err = %v, want sources too large", err)
	}
}
