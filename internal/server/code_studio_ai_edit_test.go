package server

import (
	"errors"
	"strings"
	"testing"
)

func studioEditAnswer(code, note string) string {
	return "<replacement>\n" + code + "\n</replacement>\n<note>" + note + "</note>"
}

// Code that looks like the answer format, odd line endings and invisible details have to
// survive an edit that does not touch them.
func TestParseCodeStudioEditReturnsCodeExactly(t *testing.T) {
	bom := string(rune(0xFEFF))
	for name, selection := range map[string]string{
		"plain":                   "a := 1\nb := 2\n",
		"no final newline":        "a := 1\nb := 2",
		"blank lines at the end":  "a\n\n\n",
		"blank line first":        "\n\na\n",
		"tabs and spaces":         "\tif x {\n\t    y()\t\n\t}\n",
		"closing tag in code":     "s := \"</replacement>\"\nt := `<replacement>`\n",
		"whole answer in code":    studioEditAnswer("x", "y") + "\n",
		"answer in a test":        "want := `" + studioEditAnswer("x", "y") + "`\nrun(want)\n",
		"fences":                  "```go\nx()\n```\n",
		"fence in a string":       "s := \"```\"\n",
		"think tags":              "s := \"<think>a</think>\"\n",
		"Windows line endings":    "a\r\n\tb\r\n",
		"mixed line endings":      "a\r\nb\nc\r\n",
		"Unicode":                 "s := \"äöü 日本語 👩‍👩‍👧 \u00a0\"\n",
		"byte order mark":         bom + "using System;\n",
		"entities":                "<b>&lt;a&gt; &amp;amp; \\u003c</b>\n",
		"placeholder of the user": "// ... rest of the code unchanged\nx()\n",
	} {
		for _, prefix := range []string{"", "<think>I keep <replacement>this</replacement> as it is.</think>\n\n", "Here is the code:\n"} {
			spot := codeStudioEditSpot{Language: "go", Before: "// before\n", Selection: selection, After: "// after\n"}
			// Models answer with plain line feeds.
			got, note, err := parseCodeStudioEdit(spot, prefix+studioEditAnswer(codeStudioLF(selection), "Nothing to do."))
			if err != nil || got != selection || note != "Nothing to do." {
				t.Errorf("%s, prefix %q: err=%v note=%q\ngot  %q\nwant %q", name, prefix, err, note, got, selection)
			}
			// A new line in front leaves the rest alone.
			if strings.HasPrefix(selection, bom) {
				continue
			}
			got, _, err = parseCodeStudioEdit(spot, prefix+studioEditAnswer("new()\n"+codeStudioLF(selection), "Added a call."))
			if err != nil || !strings.HasSuffix(got, selection) || !strings.HasPrefix(strings.TrimSpace(got), "new()") {
				t.Errorf("%s, prefix %q, added line: err=%v\ngot  %q\nwant it to end with %q", name, prefix, err, got, selection)
			}
		}
	}
}

func TestParseCodeStudioEditFitsTheSelection(t *testing.T) {
	tests := []struct {
		name string
		spot codeStudioEditSpot
		code string
		want string
	}{
		{"final newline comes back", codeStudioEditSpot{Selection: "a()\n", After: "c()\n"}, "b()", "b()\n"},
		{"deleted code leaves no line", codeStudioEditSpot{Selection: "a()\n", After: "c()\n"}, "", ""},
		{"inside a line", codeStudioEditSpot{Before: "f(", Selection: "a", After: ")\n"}, "b\n", "b"},
		{"new final newline at the end of the file", codeStudioEditSpot{Selection: "a"}, "a\n", "a\n"},
		{"indentation in front of the selection", codeStudioEditSpot{Before: "x\n    ", Selection: "return a", After: "\n"}, "    return b", "return b"},
		{"first line lost its indentation", codeStudioEditSpot{Selection: "    a()\n    b()\n"}, "a(1)\n    b(1)\n", "    a(1)\n    b(1)\n"},
		{"all lines lost their indentation", codeStudioEditSpot{Language: "python", Selection: "    if x:\n        a()\n    b()\n"}, "if x:\n    a(1)\nb(1)\n", "    if x:\n        a(1)\n    b(1)\n"},
		{"block at column zero", codeStudioEditSpot{Language: "python", Selection: "    if x:\n        a()\n"}, "if x:\n    a(1)\n", "    if x:\n        a(1)\n"},
		{"cases as deep as their switch", codeStudioEditSpot{Language: "go", Before: "\t", Selection: "switch x {\n\tcase 1:\n\t\ta()\n\t}", After: "\n"}, "switch x {\n\tcase 2:\n\t\ta()\n\t}", "switch x {\n\tcase 2:\n\t\ta()\n\t}"},
		{"new branch less deep than the old lines", codeStudioEditSpot{Language: "python", Before: "x\n    ", Selection: "if x:\n        a()", After: "\n"}, "if x:\n        a()\n    else:\n        c()", "if x:\n        a()\n    else:\n        c()"},
		{"indentation was the task", codeStudioEditSpot{Selection: "    a()\n    b()\n", Instruction: "Remove the indentation"}, "a()\nb()\n", "a()\nb()\n"},
		{"inserted block", codeStudioEditSpot{Language: "python", Before: "class A:\n    ", After: "\n"}, "def f(self):\n    pass", "def f(self):\n        pass"},
		{"new lines in a Windows file", codeStudioEditSpot{Selection: "a\r\nb\r\n"}, "a\nx\nb", "a\r\nx\r\nb\r\n"},
		{"inserted in a Windows file", codeStudioEditSpot{Before: "a\r\n", After: "b\r\n"}, "x\ny", "x\r\ny"},
		{"line in front of the byte order mark", codeStudioEditSpot{Selection: string(rune(0xFEFF)) + "a\n"}, "x\n" + string(rune(0xFEFF)) + "a", string(rune(0xFEFF)) + "x\na\n"},
		{"fence around the code", codeStudioEditSpot{Language: "go", Selection: "a()\n", After: "c()\n"}, "```go\nb()\n```", "b()\n"},
		{"fence in Markdown", codeStudioEditSpot{Language: "markdown", Selection: "npm i\n"}, "```sh\nnpm i\n```", "```sh\nnpm i\n```\n"},
		{"fence on request", codeStudioEditSpot{Language: "text", Selection: "npm i\n", Instruction: "Put it in ``` fences"}, "```\nnpm i\n```", "```\nnpm i\n```\n"},
	}
	for _, test := range tests {
		got, _, err := parseCodeStudioEdit(test.spot, studioEditAnswer(test.code, "ok"))
		if err != nil || got != test.want {
			t.Errorf("%s: err=%v\ngot  %q\nwant %q", test.name, err, got, test.want)
		}
	}
}

func TestParseCodeStudioEditRefusesDoubtfulAnswers(t *testing.T) {
	long := "func a() {\n\tone()\n\ttwo()\n\tthree()\n}\n"
	tests := []struct {
		name, selection, raw string
		want                 error
	}{
		{"empty", long, "", errCodeStudioAIUnreadable},
		{"only reasoning", long, "<think>hmm <replacement>", errCodeStudioAIUnreadable},
		{"no tags", long, "func a() {}", errCodeStudioAIUnreadable},
		{"cut in the code", long, "<replacement>\nfunc a() {\n\tone()\n", errCodeStudioAITruncated},
		{"cut in the closing tag", long, "<replacement>\nfunc a() {}\n</replace", errCodeStudioAITruncated},
		{"cut behind a tag that is code", "a := \"</replacement>\"\nb()\n", "<replacement>\na := \"</replacement>\"\n", errCodeStudioAITruncated},
		{"code left out", long, studioEditAnswer("func a() {\n\t// ... rest of the code unchanged\n}", "ok"), errCodeStudioAITruncated},
		{"code left out, bare dots", long, studioEditAnswer("func a() {\n\t// ...\n}", "ok"), errCodeStudioAITruncated},
		{"code left out in German", long, studioEditAnswer("func a() {\n\t// ... restlicher Code ...\n}", "ok"), errCodeStudioAITruncated},
	}
	for _, test := range tests {
		got, _, err := parseCodeStudioEdit(codeStudioEditSpot{Selection: test.selection}, test.raw)
		if !errors.Is(err, test.want) || got != "" {
			t.Errorf("%s: err=%v got %q, want %v", test.name, err, got, test.want)
		}
	}
	// Talk behind the answer and a note that names the tag are no reason to refuse.
	for raw, want := range map[string]string{
		studioEditAnswer("b()", "Done.") + "\n\nLet me know if it helps.":                 "Done.",
		studioEditAnswer("b()", "Added the </replacement> tag."):                          "Added the </replacement> tag.",
		"<replacement>\nb()\n</replacement>":                                              "",
		"```\n" + studioEditAnswer("b()", "Two\n lines.") + "\n```":                       "Two lines.",
		studioEditAnswer("b()", strings.Repeat("ä", 400)):                                 strings.Repeat("ä", codeStudioNoteMaxChars-1) + "…",
		"The tag is missing.\n</think>\n<replacement>\nb()\n</replacement><note>x</note>": "x",
	} {
		got, note, err := parseCodeStudioEdit(codeStudioEditSpot{Selection: "a()\n"}, raw)
		if err != nil || got != "b()\n" || note != want {
			t.Errorf("%q: err=%v got %q note %q, want note %q", raw, err, got, note, want)
		}
	}
}
