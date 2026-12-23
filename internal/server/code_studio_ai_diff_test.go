package server

import (
	"fmt"
	"reflect"
	"slices"
	"strings"
	"testing"
)

func TestParseCodeStudioAIChanges(t *testing.T) {
	const old, now = "1111111", "2222222"
	raw := func(status string, paths ...string) string {
		return ":100644 100644 " + old + " " + now + " " + status + "\x00" + strings.Join(paths, "\x00") + "\x00"
	}
	files := parseCodeStudioAIChanges(raw("M", "a b.go") + raw("R090", "old.go", "new.go") + raw("D", "gone.go") + raw("A", "logo.png") +
		raw("M", "config/.env") + raw("R100", "id_rsa", "notes.txt") + raw("M", "web/package-lock.json") + raw("U", "both.go") + raw("M", ".env.example") +
		"3\t1\ta b.go\x00" + "2\t0\t\x00old.go\x00new.go\x00" + "0\t9\tgone.go\x00" + "-\t-\tlogo.png\x00" + "1\t1\tconfig/.env\x00" +
		"0\t0\t\x00id_rsa\x00notes.txt\x00" + "900\t800\tweb/package-lock.json\x00" + "4\t0\tboth.go\x00" + "1\t0\t.env.example\x00")
	got := []string{}
	for _, f := range files {
		got = append(got, fmt.Sprintf("%c %s<%s +%d -%d %s", f.Status, f.Path, f.Old, f.Added, f.Deleted, f.Skip))
	}
	want := []string{"M a b.go< +3 -1 ", "R new.go<old.go +2 -0 ", "D gone.go< +0 -9 ", "A logo.png< +0 -0 binary", "M config/.env< +1 -1 secret",
		"R notes.txt<id_rsa +0 -0 secret", "M web/package-lock.json< +900 -800 generated", "U both.go< +4 -0 conflict", "M .env.example< +1 -0 "}
	if !slices.Equal(got, want) {
		t.Fatalf("got\n%s\nwant\n%s", strings.Join(got, "\n"), strings.Join(want, "\n"))
	}
	if files := parseCodeStudioAIChanges(""); len(files) != 0 {
		t.Fatalf("an empty diff has %d files", len(files))
	}
	for path, generated := range map[string]bool{"go.sum": true, "a/dist.go": false, "app.min.js": true, "x/api.pb.go": true, "node_modules/a/i.js": true,
		"locks.go": false, "yarn.lock": true, "src/generated.go": false, "src/types.generated.ts": true, "a/__snapshots__/b.ts": true, "vendor.go": false} {
		if codeStudioGeneratedPath(path) != generated {
			t.Errorf("%s: generated = %v", path, !generated)
		}
	}
}

const studioAIPatch = `diff --git a/main.go b/main.go
index 1..2 100644
--- a/main.go
+++ b/main.go
@@ -1,4 +1,5 @@ package main
 package main
-var a = 1
+var a = 2
+var b = 3
` + " \n" + ` func main() {
@@ -20,3 +21,2 @@ func other() {
 	x()
-	y()
 	z()
@@ -40,2 +40,1 @@
 last()
-gone()
\ No newline at end of file
diff --git "a/gr\303\274n.txt" "b/gr\303\274n.txt"
--- "a/gr\303\274n.txt"
+++ "b/gr\303\274n.txt"
@@ -1 +1 @@
--- a/looks like a header
+++ b/looks like a header
`

func TestCodeStudioAIDiffLines(t *testing.T) {
	hunks := parseCodeStudioAIPatch(studioAIPatch, false)
	if len(hunks) != 2 || len(hunks["main.go"]) != 3 || len(hunks["grün.txt"]) != 1 || len(hunks["grün.txt"][0].Lines) != 2 {
		t.Fatalf("hunks = %+v", hunks)
	}
	main := codeStudioAIFile{Path: "main.go", Status: 'M', Hunks: hunks["main.go"]}
	if got, want := main.changedLines(), []int{2, 3, 22, 40}; !reflect.DeepEqual(got, want) {
		t.Fatalf("changed lines = %v, want %v", got, want)
	}
	if got, want := hunks["main.go"][0].text(true), "@@ line 1\n    1  package main\n      -var a = 1\n    2 +var a = 2\n    3 +var b = 3\n    4  \n    5  func main() {\n"; got != want {
		t.Fatalf("numbered text:\n%q\nwant\n%q", got, want)
	}
	if got := hunks["main.go"][1].text(false); got != "@@ line 21\n \tx()\n-\ty()\n \tz()\n" {
		t.Fatalf("plain text: %q", got)
	}
	for line, want := range map[int]int{0: 2, 1: 2, 2: 2, 3: 3, 12: 3, 13: 22, 22: 22, 39: 40, 9999: 40, -5: 2} {
		if got := nearestCodeStudioLine(main.changedLines(), line); got != want {
			t.Errorf("line %d moves to %d, want %d", line, got, want)
		}
	}
	if got := nearestCodeStudioLine(nil, 5); got != 0 {
		t.Errorf("no changed line, got %d", got)
	}
	if cut := parseCodeStudioAIPatch(studioAIPatch, true); len(cut) != 1 || cut["main.go"] == nil {
		t.Fatalf("a cut patch must lose its last file only: %v", cut)
	}
	// Long hunks are split so that a part of them can be shown; the numbers go on.
	long := parseCodeStudioAIPatch("--- /dev/null\n+++ b/n.txt\n@@ -0,0 +1,450 @@\n"+strings.Repeat("+x\n", 450), false)["n.txt"]
	if len(long) != 3 || long[1].Start != 201 || long[2].Start != 401 || len(long[2].Lines) != 50 {
		t.Fatalf("split hunks: %d", len(long))
	}
	// The whole file is gone: "+0,0" names no line.
	gone := parseCodeStudioAIPatch("--- a/n.txt\n+++ b/n.txt\n@@ -1,2 +0,0 @@\n-a\n-b\n", false)["n.txt"]
	if lines := (codeStudioAIFile{Hunks: gone}).changedLines(); len(lines) != 0 {
		t.Fatalf("an empty file has the changed lines %v", lines)
	}
}

func studioAIFile(path string, lines int) codeStudioAIFile {
	file := codeStudioAIFile{Path: path, Status: 'M', Added: lines}
	for start := 0; start < lines; start += 10 {
		hunk := codeStudioAIHunk{Start: start + 1}
		for range min(10, lines-start) {
			hunk.Lines = append(hunk.Lines, "+"+strings.Repeat("x", 19))
		}
		file.Hunks = append(file.Hunks, hunk)
	}
	return file
}

func TestCodeStudioAILineText(t *testing.T) {
	long := strings.Repeat("ü", codeStudioLineTextMax+50)
	file := codeStudioAIFile{Path: "a.go", Hunks: []codeStudioAIHunk{
		{Start: 4, Lines: []string{" \tsame ", "-gone", "+", "+  indented", "+" + long}},
		{Start: 20, Lines: []string{"-removed at the end"}},
		{Start: 30, Lines: []string{"+api_key = \"abcdefghijklmnop1234567890\"", "+url := \"https://user:hunter2@example.org/x\"", "+func apiKey(name string) string {"}},
	}}
	for line, want := range map[int]string{4: "\tsame ", 5: "", 6: "  indented", 7: long[:2*codeStudioLineTextMax], 8: "", 19: "", 20: "",
		30: "", 31: "", 32: "func apiKey(name string) string {"} {
		if got := file.lineText(line); got != want {
			t.Errorf("line %d = %q, want %q", line, got, want)
		}
	}
}

func TestFitCodeStudioAIDiff(t *testing.T) {
	secret := codeStudioAIFile{Path: ".env", Status: 'M', Skip: codeStudioSkipSecret, Hunks: []codeStudioAIHunk{{Start: 1, Lines: []string{"+KEY=hunter2"}}}}
	gone := codeStudioAIFile{Path: "gone.go", Status: 'D', Deleted: 7, Hunks: []codeStudioAIHunk{{Start: 1, Lines: []string{"-old"}}}}
	files := []codeStudioAIFile{studioAIFile("big.go", 400), secret, gone, studioAIFile("small.go", 10), studioAIFile("tiny.go", 1)}

	all := fitCodeStudioAIDiff(files, 100_000, false)
	if all.Truncated || !reflect.DeepEqual(all.Skipped, []codeStudioAISkipped{{Path: ".env", Reason: "secret"}}) || strings.Contains(all.Text, "hunter2") {
		t.Fatalf("everything fits: truncated=%v skipped=%v", all.Truncated, all.Skipped)
	}
	if strings.Count(all.Text, "+x") != 411 || !strings.Contains(all.Text, "=== gone.go (deleted, +0 -7)\n") || strings.Contains(all.Text, "-old") ||
		!strings.Contains(all.Text, ".env (content not shown: secret, +0 -0)") {
		t.Fatalf("text:\n%.2000s", all.Text)
	}
	if order := []int{strings.Index(all.Text, "big.go"), strings.Index(all.Text, "gone.go"), strings.Index(all.Text, "small.go"), strings.Index(all.Text, "tiny.go")}; !slices.IsSorted(order) {
		t.Fatalf("files changed their order: %v", order)
	}

	cut := fitCodeStudioAIDiff(files, 3000, false)
	want := []codeStudioAISkipped{{Path: "big.go", Reason: "too_large", Partial: true}, {Path: ".env", Reason: "secret"}}
	if !cut.Truncated || !reflect.DeepEqual(cut.Skipped, want) {
		t.Fatalf("truncated=%v skipped=%+v", cut.Truncated, cut.Skipped)
	}
	shown := strings.Count(cut.Text, "+x")
	if shown <= 11 || shown >= 411 || (shown-11)%10 != 0 || len(cut.Files[0].Hunks)*10+11 != shown || len(files[0].Hunks) != 40 {
		t.Fatalf("%d lines shown, %d hunks kept, %d in the source", shown, len(cut.Files[0].Hunks), len(files[0].Hunks))
	}
	if !strings.Contains(cut.Text, "big.go (only the first part is shown: too large, +400 -0)") {
		t.Fatalf("the model does not learn what is missing:\n%s", cut.Text[len(cut.Text)-300:])
	}
	none := fitCodeStudioAIDiff(files[:1], 100, false)
	if !none.Truncated || none.shown() || !reflect.DeepEqual(none.Skipped, []codeStudioAISkipped{{Path: "big.go", Reason: "too_large"}}) {
		t.Fatalf("nothing fits: %+v", none.Skipped)
	}
}

func TestCodeStudioAIFileContent(t *testing.T) {
	key := codeStudioAIFile{Path: "a.txt", Hunks: []codeStudioAIHunk{{Start: 1, Lines: []string{"+-----BEGIN RSA " + "PRIVATE KEY-----", "+abc"}}}}
	key.skipByContent()
	generated := codeStudioAIFile{Path: "a.go", Hunks: []codeStudioAIHunk{{Start: 1, Lines: []string{"+// Code generated by x. DO NOT EDIT.", "+package a"}}}}
	generated.skipByContent()
	about := codeStudioAIFile{Path: "a.go", Hunks: []codeStudioAIHunk{{Start: 90, Lines: []string{`+	return "Code generated by x. DO NOT EDIT."`}}}}
	about.skipByContent()
	if key.Skip != "secret" || generated.Skip != "generated" || about.Skip != "" {
		t.Fatalf("key %q, generated %q, about %q", key.Skip, generated.Skip, about.Skip)
	}
}

func TestReadCodeStudioFindings(t *testing.T) {
	files := []codeStudioAIFile{
		{Path: "src/main.go", Status: 'M', Hunks: parseCodeStudioAIPatch(studioAIPatch, false)["main.go"]},
		{Path: "src/a/util.go", Status: 'A', Hunks: []codeStudioAIHunk{{Start: 1, Lines: []string{"+a", "+b"}}}},
		{Path: "src/b/util.go", Status: 'A', Hunks: []codeStudioAIHunk{{Start: 1, Lines: []string{"+a"}}}},
		{Path: "gone.go", Status: 'D'},
	}
	finding := func(path, line, severity, title string) string {
		return fmt.Sprintf(`{"path":%q,"line":%s,"severity":%q,"title":%q,"detail":"d"}`, path, line, severity, title)
	}
	answer := `{"findings":[` + strings.Join([]string{
		finding("src/main.go", "2", "low", "exact"),
		finding("b/src/main.go", `"L15-17"`, "Critical", "moved"),
		finding("/workspace/src/main.go", "null", "odd", "no line"),
		finding("main.go", "40", "high", "only the name"),
		finding("util.go", "1", "high", "ambiguous"),
		finding("../src/main.go", "1", "high", "way out"),
		finding("other.go", "1", "high", "not in the diff"),
		finding("gone.go", "1", "high", "deleted file"),
		finding("", "1", "high", "no path"),
		finding("src/main.go", "2", "low", "exact"),
	}, ",") + `]}`
	want := []codeStudioAIFinding{
		{"src/main.go", 22, "high", "moved", "d", "\tz()"}, {"src/main.go", 40, "high", "only the name", "d", "last()"},
		{"src/main.go", 2, "medium", "no line", "d", "var a = 2"}, {"src/main.go", 2, "low", "exact", "d", "var a = 2"},
	}
	for name, text := range map[string]string{
		"plain":            answer,
		"reasoning":        `<think>Maybe {"findings":[]} is enough. {x}</think>` + answer,
		"no opening tag":   "Let me see {a}.\n</think>\n" + answer,
		"fence":            "```json\n" + answer + "\n```",
		"text around it":   "Here is my review of {main.go}:\n\n" + answer + "\n\nI hope {this} helps.",
		"list only":        strings.TrimSuffix(strings.TrimPrefix(answer, `{"findings":`), "}"),
		"list in a fence":  "```\n" + strings.TrimSuffix(strings.TrimPrefix(answer, `{"findings":`), "}") + "\n```",
		"earlier attempts": `{"findings":[]} Wait, there is more: ` + answer,
	} {
		got, err := readCodeStudioFindings(text, files)
		if err != nil || !reflect.DeepEqual(got, want) {
			t.Errorf("%s: err=%v\ngot  %+v\nwant %+v", name, err, got, want)
		}
	}
	for _, text := range []string{`{"findings":[]}`, "[]", "```json\n[]\n```"} {
		if got, err := readCodeStudioFindings(text, files); err != nil || got == nil || len(got) != 0 {
			t.Errorf("no problems in %q: %v %v", text, got, err)
		}
	}
	for _, text := range []string{"", "Looks good to me!", `{"findings":[{"path":"src/main.go"`, `{"problems":[]}`, `{"problems":[{"message":"x"}]}`, `{"findings":"none"}`, "<think>{\"findings\":"} {
		if _, err := readCodeStudioFindings(text, files); err == nil {
			t.Errorf("%q was accepted", text)
		}
	}
	many := []string{}
	for i := range 50 {
		many = append(many, finding("src/main.go", "2", "low", fmt.Sprint(i)))
	}
	if got, _ := readCodeStudioFindings(`[`+strings.Join(many, ",")+`]`, files); len(got) != codeStudioFindingsMax {
		t.Errorf("%d findings", len(got))
	}
}

func TestReadCodeStudioCommitMessage(t *testing.T) {
	for text, want := range map[string][2]string{
		`{"subject":"Add x.","body":"Why"}`:                              {"Add x", "Why"},
		`{"subject":"Add x...","body":null}`:                             {"Add x...", ""},
		`{"subject":"Add  x","body":["one","two"]}`:                      {"Add x", "one\ntwo"},
		"{\"subject\":\"Add x\",\"body\":\"one\n\ttwo\"}":                {"Add x", "one\n\ttwo"},
		`{"subject":"Add x\nmore","body":"rest"}`:                        {"Add x", "more\n\nrest"},
		"```json\n{\"subject\":\"Say \\\"{hi}\\\"\",\"body\":\"\"}\n```": {`Say "{hi}"`, ""},
	} {
		subject, body, err := readCodeStudioCommitMessage(text)
		if err != nil || subject != want[0] || body != want[1] {
			t.Errorf("%s: %q %q %v", text, subject, body, err)
		}
	}
	for _, text := range []string{`{"subject":"","body":"x"}`, `{"subject":" . "}`, `{"body":"x"}`, "Add x"} {
		if subject, _, err := readCodeStudioCommitMessage(text); err == nil {
			t.Errorf("%q gave %q", text, subject)
		}
	}
	long := strings.Repeat("long ", 30)
	if subject, _, _ := readCodeStudioCommitMessage(`{"subject":"` + long + `"}`); subject != strings.TrimSpace(long) {
		t.Errorf("a long subject was cut: %q", subject)
	}
}
