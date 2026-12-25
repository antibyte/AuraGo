package reference

import (
	"encoding/json"
	"flag"
	"os"
	"strings"
	"testing"
)

const studioWordsFile = "../../../ui/js/desktop/apps/code-studio/wasbas-words.js"

var updateStudioWords = flag.Bool("update-studio-words", false, "write the names Code Studio colours in BASIC files")

// Code Studio colours BASIC files without asking the server, which may have WasBas switched off. Its names come from here.
func TestStudioWordsMatchReference(t *testing.T) {
	body, _ := JSON("en")
	var doc struct {
		Keywords []string `json:"keywords"`
		Types    []string `json:"types"`
		Builtins []struct {
			Name    string   `json:"name"`
			Aliases []string `json:"aliases"`
		} `json:"builtins"`
	}
	if err := json.Unmarshal(body, &doc); err != nil {
		t.Fatal(err)
	}
	var builtins []string
	for _, entry := range doc.Builtins {
		builtins = append(append(builtins, entry.Name), entry.Aliases...)
	}
	var text strings.Builder
	text.WriteString("    // The names that wasbas-lang.js colours. Written by\n" +
		"    // go test ./internal/wasbas/reference -run TestStudioWordsMatchReference -update-studio-words\n    const WASBAS_WORDS = {\n")
	for _, list := range []struct {
		name  string
		words []string
	}{{"keywords", doc.Keywords}, {"types", doc.Types}, {"builtins", builtins}} {
		text.WriteString("        " + list.name + ": '" + strings.Join(quietWords(list.words), "|") + "'.split('|'),\n")
	}
	text.WriteString("    };\n")
	want := strings.Replace(text.String(), "),\n    };", ")\n    };", 1)
	if *updateStudioWords {
		if err := os.WriteFile(studioWordsFile, []byte(want), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	got, err := os.ReadFile(studioWordsFile)
	if err != nil {
		t.Fatal(err)
	}
	if strings.ReplaceAll(string(got), "\r\n", "\n") != want {
		t.Errorf("%s is out of date; run this test with -update-studio-words", studioWordsFile)
	}
}

// quietWords leaves out what is no name, such as "?".
func quietWords(words []string) []string {
	var kept []string
	for _, word := range words {
		if !strings.ContainsAny(word, "'|\\ ?") {
			kept = append(kept, word)
		}
	}
	return kept
}
