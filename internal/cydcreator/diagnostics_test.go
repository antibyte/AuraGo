package cydcreator

import (
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"regexp"
	"strings"
	"testing"
	"time"
	"unicode/utf8"
)

func readDiagFixture(t *testing.T, name string) string {
	t.Helper()
	data, err := os.ReadFile(filepath.Join("testdata", "diagnostics", name))
	if err != nil {
		t.Fatal(err)
	}
	return string(data)
}

func TestParseDiagnosticsCompileFixture(t *testing.T) {
	got := ParseDiagnostics(readDiagFixture(t, "compile_errors.txt"), "/work/ccb_0123456789ab/")
	want := []Diagnostic{
		{File: "src/app/sensors.h", Line: 5, Column: 13, Severity: "warning", Message: "'int counter' defined but not used [-Wunused-variable]"},
		{File: "src/app/app_main.cpp", Line: 42, Column: 5, Severity: "error", Message: "'update_weather' was not declared in this scope"},
		{File: "src/app/app_main.cpp", Line: 42, Column: 5, Severity: "note", Message: "suggested alternative: 'update_weathr'"},
		{File: "src/app/app_main.cpp", Line: 3, Column: 10, Severity: "error", Message: "missing_lib.h: No such file or directory"},
		{File: "src/generated/ui.cpp", Line: 118, Column: 22, Severity: "error", Message: "'ui_lbl_temp' was not declared in this scope", Generated: true},
		{File: "/root/.platformio/packages/framework-arduinoespressif32/libraries/WiFi/src/WiFiGeneric.h", Line: 120, Column: 10,
			Severity: "error", Message: "'wifi_event_t' has not been declared"},
		{File: "lib/cyd_template/src/cyd_wifi.cpp", Line: 77, Column: 9, Severity: "warning", Message: "unused variable 'retries' [-Wunused-variable]", Generated: true},
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("diagnostics:\n%s\nwant\n%s", dumpDiags(got), dumpDiags(want))
	}
}

func TestParseDiagnosticsLinkFixture(t *testing.T) {
	got := ParseDiagnostics(readDiagFixture(t, "link_errors.txt"), "/work/ccb_0123456789ab")
	want := []Diagnostic{
		{Severity: "error", Message: "undefined reference to `fetch_forecast()'"},
		{Severity: "error", Message: "multiple definition of `on_btn_refresh_clicked(_lv_event_t*)'"},
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("diagnostics:\n%s\nwant\n%s", dumpDiags(got), dumpDiags(want))
	}
}

func dumpDiags(list []Diagnostic) string {
	var b strings.Builder
	for _, d := range list {
		fmt.Fprintf(&b, "  %+v\n", d)
	}
	return b.String()
}

func TestParseDiagnosticsLineForms(t *testing.T) {
	cases := []struct {
		name, line, root string
		want             []Diagnostic
	}{
		{"ansi colors",
			"\x1b[01m\x1b[K/work/ccb_x/src/app/ui_glue.cpp:7:1:\x1b[m\x1b[K \x1b[01;31m\x1b[Kerror: \x1b[m\x1b[Kexpected ';' before '}' token",
			"/work/ccb_x/",
			[]Diagnostic{{File: "src/app/ui_glue.cpp", Line: 7, Column: 1, Severity: "error", Message: "expected ';' before '}' token"}}},
		{"crlf relative", "src/app/a.cpp:3:4: warning: shadowed\r", "/work/ccb_x",
			[]Diagnostic{{File: "src/app/a.cpp", Line: 3, Column: 4, Severity: "warning", Message: "shadowed"}}},
		{"no column", "/work/ccb_x/src/app/a.cpp:12: error: bad thing", "/work/ccb_x",
			[]Diagnostic{{File: "src/app/a.cpp", Line: 12, Severity: "error", Message: "bad thing"}}},
		{"windows path", `C:\work\ccb_x\src\app\a.cpp:5:2: error: winerr`, `C:\work\ccb_x`,
			[]Diagnostic{{File: "src/app/a.cpp", Line: 5, Column: 2, Severity: "error", Message: "winerr"}}},
		{"dot slash", "./src/app/a.cpp:1:1: note: n", "",
			[]Diagnostic{{File: "src/app/a.cpp", Line: 1, Column: 1, Severity: "note", Message: "n"}}},
		{"board config is generated", "/work/ccb_x/include/board_config.h:9:1: error: e", "/work/ccb_x",
			[]Diagnostic{{File: "include/board_config.h", Line: 9, Column: 1, Severity: "error", Message: "e", Generated: true}}},
		{"warning outside project dropped", "/usr/include/x.h:1:1: warning: w", "/work/ccb_x", nil},
		{"library note dropped", "/work/ccb_x/.pio/libdeps/e/lvgl/src/lv.h:1:1: note: n", "/work/ccb_x", nil},
		{"context lines ignored", "/work/ccb_x/src/app/a.cpp: In function 'void f()':\n" +
			"In file included from /work/ccb_x/src/app/a.cpp:1:\n" +
			"                 from /work/ccb_x/src/app/b.cpp:2:\n" +
			"/work/ccb_x/src/app/a.cpp:10:5:   required from here", "/work/ccb_x", nil},
		{"indented excerpt lines ignored",
			"   42 |     fetch_forecast(); // undefined reference to `fetch_forecast()'\n" +
				"\t/work/ccb_x/src/app/a.cpp:3:4: error: tab indented\n" +
				"  src/app/a.cpp:3:4: warning: space indented\n" +
				"      | multiple definition of `x'", "/work/ccb_x", nil},
		{"unindented linker line kept", "ld: undefined reference to `f()'", "",
			[]Diagnostic{{Severity: "error", Message: "undefined reference to `f()'"}}},
		{"project warning quoting a linker text", "src/app/app_main.cpp:12:5: warning: #warning undefined reference to f", "",
			[]Diagnostic{{File: "src/app/app_main.cpp", Line: 12, Column: 5, Severity: "warning", Message: "#warning undefined reference to f"}}},
		{"project note quoting a linker text", "/work/ccb_x/src/app/a.cpp:3:1: note: multiple definition of x", "/work/ccb_x",
			[]Diagnostic{{File: "src/app/a.cpp", Line: 3, Column: 1, Severity: "note", Message: "multiple definition of x"}}},
		{"note outside the project quoting a linker text", "/usr/include/x.h:1:1: note: multiple definition of x", "/work/ccb_x", nil},
		{"error quoting a linker text keeps its place", "src/app/a.cpp:4:2: error: undefined reference to g", "",
			[]Diagnostic{{File: "src/app/a.cpp", Line: 4, Column: 2, Severity: "error", Message: "undefined reference to g"}}},
		{"ld line with a source line number", "/work/ccb_x/src/app/a.cpp:42: undefined reference to `f()'", "/work/ccb_x",
			[]Diagnostic{{Severity: "error", Message: "undefined reference to `f()'"}}},
	}
	for _, tc := range cases {
		got := ParseDiagnostics(tc.line, tc.root)
		if !reflect.DeepEqual(got, tc.want) {
			t.Errorf("%s:\n%s\nwant\n%s", tc.name, dumpDiags(got), dumpDiags(tc.want))
		}
	}
}

func TestParseDiagnosticsMessageCap(t *testing.T) {
	long := strings.Repeat("ä", 2000)
	got := ParseDiagnostics("src/app/a.cpp:1:1: error: "+long, "")
	if len(got) != 1 {
		t.Fatalf("got %d diagnostics", len(got))
	}
	msg := got[0].Message
	if len(msg) > maxDiagMessageBytes+len("…") || !strings.HasSuffix(msg, "…") || !utf8.ValidString(msg) {
		t.Fatalf("message not capped cleanly: %d bytes", len(msg))
	}
}

func TestParseDiagnosticsFileCap(t *testing.T) {
	// A #line directive lets a source file name any path it likes.
	long := "src/generated/" + strings.Repeat("ж", 2000) + ".cpp"
	got := ParseDiagnostics(long+":3:1: error: boom", "")
	if len(got) != 1 {
		t.Fatalf("got %d diagnostics", len(got))
	}
	d := got[0]
	if len(d.File) > maxDiagMessageBytes+len("…") || !strings.HasSuffix(d.File, "…") || !utf8.ValidString(d.File) {
		t.Fatalf("file not clipped cleanly: %d bytes", len(d.File))
	}
	if !d.Generated {
		t.Fatal("Generated must be computed from the full path before the file is clipped")
	}
}

func TestParseDiagnosticsLinearCap(t *testing.T) {
	// The linear code needs milliseconds; the old quadratic one needed about
	// 20 s. 5 s leaves room for the race detector (5-10x slower) and still
	// catches the regression.
	const limit = 5 * time.Second
	var b strings.Builder
	for i := 0; i < 60000; i++ {
		fmt.Fprintf(&b, "src/app/a.cpp:%d:1: note: n%d\n", i+1, i)
	}
	for i := 0; i < 60000; i++ {
		fmt.Fprintf(&b, "src/app/b.cpp:%d:1: error: e%d\n", i+1, i)
	}
	start := time.Now()
	got := ParseDiagnostics(b.String(), "")
	if elapsed := time.Since(start); elapsed > limit {
		t.Fatalf("ParseDiagnostics took %v on a 120k line log", elapsed)
	}
	if len(got) != maxDiagnostics {
		t.Fatalf("%d diagnostics, want %d", len(got), maxDiagnostics)
	}
	for i, d := range got {
		if d.Severity != "error" || d.Message != fmt.Sprintf("e%d", i) {
			t.Fatalf("entry %d = %+v, want the first %d errors in log order", i, d, maxDiagnostics)
		}
	}

	// capDiagnostics itself must be linear, whatever the caller collected.
	list := make([]Diagnostic, 0, 120000)
	for i := 0; i < 60000; i++ {
		list = append(list, Diagnostic{Severity: "note", Message: fmt.Sprintf("n%d", i)})
	}
	for i := 0; i < 60000; i++ {
		list = append(list, Diagnostic{Severity: "error", Message: fmt.Sprintf("e%d", i)})
	}
	start = time.Now()
	capped := capDiagnostics(list)
	if elapsed := time.Since(start); elapsed > limit {
		t.Fatalf("capDiagnostics took %v on 120k entries", elapsed)
	}
	if len(capped) != maxDiagnostics || capped[0].Message != "e0" || capped[maxDiagnostics-1].Message != "e199" {
		t.Fatalf("capDiagnostics kept %d entries, first %q", len(capped), capped[0].Message)
	}
}

// cyd-build's library note (one per missing curated header) survives the cap
// and the collection limit even when it comes last after 250 findings.
func TestCapDiagnosticsKeepsTheFirstErrorAndLibraryNotes(t *testing.T) {
	libNote := func(i int) Diagnostic {
		return Diagnostic{File: "src/app/s.cpp", Line: i, Severity: SeverityNote,
			Message: fmt.Sprintf(`H%d.h is in the curated library lib%d, which this project does not enable: enable lib%d in the project settings (update_layout op set_settings, "libraries"); builds cannot install libraries`, i, i, i)}
	}
	var list []Diagnostic
	for i := 0; i < 100; i++ {
		list = append(list, Diagnostic{Severity: SeverityNote, Message: fmt.Sprintf("note%d", i)})
	}
	for i := 0; i < 100; i++ {
		list = append(list, Diagnostic{Severity: SeverityWarning, Message: fmt.Sprintf("warning%d", i)})
	}
	for i := 0; i < 49; i++ {
		list = append(list, Diagnostic{Severity: SeverityError, Message: fmt.Sprintf("error%d", i)})
	}
	list = append(list, libNote(1))
	got := capDiagnostics(list)
	counts := map[int]int{}
	for _, d := range got {
		counts[diagnosticClass(d)]++
	}
	if len(got) != maxDiagnostics || got[len(got)-1] != libNote(1) || counts[diagError] != 49 || counts[diagWarning] != 100 ||
		counts[diagOtherNote] != 50 || got[50].Message != "warning0" || got[150].Message != "error0" {
		t.Fatalf("kept %d entries %v, last %+v", len(got), counts, got[len(got)-1])
	}

	// Only the first 16 library notes rank ahead of the errors; later ones
	// compete as other notes.
	list = nil
	for i := 0; i < 300; i++ {
		list = append(list, libNote(i))
	}
	for i := 0; i < 190; i++ {
		list = append(list, Diagnostic{Severity: SeverityError, Message: fmt.Sprintf("e%d", i)})
	}
	got = capDiagnostics(list)
	counts = map[int]int{}
	for _, d := range got {
		counts[diagnosticClass(d)]++
	}
	if len(got) != maxDiagnostics || got[0] != libNote(0) || got[maxLibraryNotes-1] != libNote(maxLibraryNotes-1) ||
		counts[diagLibraryNote] != 16 || counts[diagError] != 184 || got[len(got)-1].Message != "e183" {
		t.Fatalf("kept %d entries %v, first %+v", len(got), counts, got[0])
	}

	// Under the cap every library note stays, also past the 16th.
	var short strings.Builder
	short.WriteString("/work/b1/src/app/s.cpp:1:10: fatal error: H0.h: No such file or directory\n")
	for i := 0; i < 30; i++ {
		d := libNote(i)
		fmt.Fprintf(&short, "/work/b1/%s:%d:10: note: %s\n", d.File, d.Line+1, d.Message)
	}
	if parsed := ParseDiagnostics(short.String(), "/work/b1"); len(parsed) != 31 {
		t.Fatalf("parsed %d of 31 entries", len(parsed))
	} else if ordered, keep := OrderAgentDiagnostics(parsed); keep != 1+maxLibraryNotes || len(ordered) != 31 {
		t.Fatalf("agent order keeps %d of %d", keep, len(ordered))
	}

	// ParseDiagnostics does not drop the note while collecting 250 notes before it.
	var log strings.Builder
	for i := 1; i <= 250; i++ {
		fmt.Fprintf(&log, "/work/b1/src/app/a.cpp:%d:1: note: candidate %d\n", i, i)
	}
	log.WriteString("/work/b1/src/app/s.cpp:1:10: fatal error: DHT.h: No such file or directory\n")
	log.WriteString(`/work/b1/src/app/s.cpp:1:10: note: DHT.h is in the curated library dht, which this project does not enable: enable dht in the project settings (update_layout op set_settings, "libraries"); builds cannot install libraries` + "\n")
	parsed := ParseDiagnostics(log.String(), "/work/b1")
	if len(parsed) != maxDiagnostics || parsed[len(parsed)-1].Severity != SeverityNote || !libraryHint(parsed[len(parsed)-1]) ||
		parsed[len(parsed)-2].Severity != SeverityError {
		t.Fatalf("parsed %d entries, last two %+v", len(parsed), parsed[len(parsed)-2:])
	}
	if ordered, keep := OrderAgentDiagnostics(parsed); keep != 2 || ordered[0].Severity != SeverityError || !libraryHint(ordered[1]) {
		t.Fatalf("agent order keep %d: %+v %+v", keep, ordered[0], ordered[1])
	}
}

// libraryHint matches exactly the note cyd-build writes and nothing user code
// can print.
func TestLibraryHintMatchesCydBuild(t *testing.T) {
	data, err := os.ReadFile(filepath.Join("..", "..", "deploy", "docker", "cyd-builder", "cyd-build"))
	if err != nil {
		t.Fatal(err)
	}
	m := regexp.MustCompile(`'%s:%s:%s: note: (%s is in the curated library %s, [^']*)'\s*\n\s*'(project settings [^']*?)\\n'`).FindStringSubmatch(string(data))
	if m == nil {
		t.Fatal("library_note's format string not found in cyd-build")
	}
	note := fmt.Sprintf(m[1]+m[2], "DHT.h", "dht", "dht")
	if !libraryHint(Diagnostic{Severity: SeverityNote, Message: note}) {
		t.Fatalf("cyd-build's note %q is not recognized", note)
	}
	for _, msg := range []string{"#pragma message: " + note, "'#pragma message: " + note + "'", "candidate: " + note,
		strings.Replace(note, "enable dht in", "enable wifi in", 1), note + " x"} {
		if libraryHint(Diagnostic{Severity: SeverityNote, Message: msg}) {
			t.Errorf("user note counted as a library note: %q", msg)
		}
	}
	if libraryHint(Diagnostic{Severity: SeverityWarning, Message: note}) {
		t.Error("a warning counted as a library note")
	}
}

func TestCapDiagnosticsPriority(t *testing.T) {
	var list []Diagnostic
	add := func(sev string, n int) {
		for i := 0; i < n; i++ {
			list = append(list, Diagnostic{Severity: sev, Message: fmt.Sprintf("%s%d", sev, i)})
		}
	}
	add("note", 100)
	add("warning", 100)
	add("error", 150)
	got := capDiagnostics(list)
	counts := map[string]int{}
	for _, d := range got {
		counts[d.Severity]++
	}
	if len(got) != maxDiagnostics || counts["error"] != 150 || counts["warning"] != 50 || counts["note"] != 0 {
		t.Fatalf("kept %d entries %v, want 150 errors + 50 warnings", len(got), counts)
	}
	if got[0].Message != "warning0" || got[49].Message != "warning49" || got[50].Message != "error0" {
		t.Fatalf("log order not preserved: %q %q %q", got[0].Message, got[49].Message, got[50].Message)
	}

	// Under the cap nothing is dropped and the input is returned unchanged.
	small := []Diagnostic{{Severity: "note", Message: "n"}, {Severity: "error", Message: "e"}}
	if got := capDiagnostics(small); len(got) != 2 || got[0].Message != "n" || got[1].Message != "e" {
		t.Fatalf("small list changed: %+v", got)
	}
}

func TestParseDiagnosticsCap(t *testing.T) {
	var b strings.Builder
	for i := 0; i < 250; i++ {
		fmt.Fprintf(&b, "src/app/a.cpp:%d:1: warning: w%d\n", i+1, i)
	}
	for i := 0; i < 30; i++ {
		fmt.Fprintf(&b, "src/app/a.cpp:%d:1: note: n%d\n", i+1, i)
	}
	b.WriteString("src/app/a.cpp:999:1: error: the real problem\n")
	got := ParseDiagnostics(b.String(), "")
	if len(got) != maxDiagnostics {
		t.Fatalf("%d diagnostics, want %d", len(got), maxDiagnostics)
	}
	last := got[len(got)-1]
	if last.Severity != "error" || last.Message != "the real problem" {
		t.Fatalf("error was dropped: last = %+v", last)
	}
	for _, d := range got {
		if d.Severity == "note" {
			t.Fatal("notes must be dropped before warnings")
		}
	}
	if got[0].Message != "w0" || got[198].Message != "w198" {
		t.Fatalf("log order not preserved: %q .. %q", got[0].Message, got[198].Message)
	}

	b.Reset()
	for i := 0; i < 250; i++ {
		fmt.Fprintf(&b, "src/app/a.cpp:%d:1: error: e%d\n", i+1, i)
	}
	errs := ParseDiagnostics(b.String(), "")
	if len(errs) != maxDiagnostics || errs[0].Message != "e0" || errs[199].Message != "e199" {
		t.Fatalf("error cap: %d entries, first %q last %q", len(errs), errs[0].Message, errs[len(errs)-1].Message)
	}
}

func TestIsGeneratedPath(t *testing.T) {
	cases := map[string]bool{
		"src/generated/ui.cpp": true, "src/generated/fonts.json": true, "lib/cyd_template/src/cyd.h": true,
		"include/board_config.h": true, "platformio.ini": true, "partitions.csv": true, "./src/generated/ui.h": true,
		`src\generated\ui.cpp`: true,
		"src/app/app_main.cpp": false, "src/generatedx/ui.cpp": false, "lib/other/x.cpp": false, "cyd.project.json": false,
		"assets/sun.png": false, "": false,
	}
	for rel, want := range cases {
		if got := IsGeneratedPath(rel); got != want {
			t.Errorf("IsGeneratedPath(%q) = %v, want %v", rel, got, want)
		}
	}
}

func TestIsEditablePath(t *testing.T) {
	cases := map[string]bool{
		"src/app/app_main.cpp": true, "src/app/app_events.cpp": true, "src/app/net/weather.h": true,
		"src/app/a/b/c/d/x.hpp": true, "src/app/util.c": true, "src/app/my-file_2.cpp": true,
		"src/app/a/b/c/d/e/x.cpp": false, // five directory levels
		"src/app/x.ino":           false, "src/app/x.CPP": false, "src/app/x": false, "src/app/": false,
		"src/app/../x.cpp": false, "src/app/./x.cpp": false, "src/app/.hidden.cpp": false, "src/app/.git/x.cpp": false,
		"src/app//x.cpp": false, `src\app\x.cpp`: false, "/src/app/x.cpp": false, "src/generated/ui.cpp": false,
		"src/app/x y.cpp": false, "src/app/x\x00.cpp": false, "src/apps/x.cpp": false, "": false,
		"src/app/" + strings.Repeat("a", 150) + ".cpp": false,
		// Segment length: 64 bytes at most.
		"src/app/" + strings.Repeat("a", 60) + ".cpp": true,
		"src/app/" + strings.Repeat("a", 61) + ".cpp": false,
		// Windows aliases: a trailing dot is dropped, so net. is net.
		"src/app/net./x.cpp": false, "src/app/x./y.cpp": false, "src/app/a-/x.cpp": true, "src/app/a_/x.cpp": true,
		// Windows device names, with or without extension, in files and folders.
		"src/app/aux/x.cpp": false, "src/app/Con.h": false, "src/app/com1.cpp": false, "src/app/NUL.c": false,
		"src/app/prn/x.cpp": false, "src/app/lpt9.h": false, "src/app/LPT0.hpp": false, "src/app/con.tainer.cpp": false,
		"src/app/COM0.c": false, "src/app/x/aux.cpp": false,
		"src/app/console.cpp": true, "src/app/com10.cpp": true, "src/app/auxiliary.h": true, "src/app/lpt.h": true,
		"src/app/com.cpp": true, "src/app/nulx.c": true, "src/app/a.con.cpp": true,
		// Windows alternate data streams and drive letters.
		"src/app/x.cpp:s": false, "src/app/C:x.cpp": false, "src/app/x.cpp::$DATA": false,
		// The prefix is case-sensitive; non-ASCII look-alikes are rejected.
		"SRC/APP/x.cpp": false, "Src/app/x.cpp": false, "src/App/x.cpp": false,
		"src/app/с.cpp": false, "src/app/ä.cpp": false, "src/app/x.cpр": false,
	}
	for rel, want := range cases {
		if got := IsEditablePath(rel); got != want {
			t.Errorf("IsEditablePath(%q) = %v, want %v", rel, got, want)
		}
	}
}
