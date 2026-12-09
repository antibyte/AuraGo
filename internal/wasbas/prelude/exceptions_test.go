package prelude_test

import (
	"regexp"
	"strconv"
	"testing"

	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/prelude"
)

// caseLine matches one "Case n" line of __RuntimeText and the Return line that
// follows it.
var caseLine = regexp.MustCompile(`(?m)^[ \t]*Case ([0-9]+)[ \t]*\r?\n[ \t]*Return "([^"]*)"`)

// TestRuntimeMessages checks the message table of RuntimeError (Part 0 section
// 7.2) against diag.RuntimeMessage: every Case returns its text, and every
// number up to 1000 that diag.RuntimeMessage knows has a Case.
func TestRuntimeMessages(t *testing.T) {
	text := ""
	for _, m := range prelude.Modules() {
		if m.Name == "exceptions" {
			text = m.Text
		}
	}
	if text == "" {
		t.Fatal("prelude.Modules has no exceptions module")
	}
	cases := map[int]string{}
	for _, match := range caseLine.FindAllStringSubmatch(text, -1) {
		n, _ := strconv.Atoi(match[1])
		cases[n] = match[2]
		if want := diag.RuntimeMessage(n); match[2] != want {
			t.Errorf("Case %d returns %q, diag.RuntimeMessage gives %q", n, match[2], want)
		}
	}
	if len(cases) == 0 {
		t.Fatal("exceptions.bas has no Case lines")
	}
	for n := 0; n <= 1000; n++ {
		msg := diag.RuntimeMessage(n)
		if msg == "Runtime error "+strconv.Itoa(n) {
			continue
		}
		if _, ok := cases[n]; !ok {
			t.Errorf("exceptions.bas has no Case %d (%q)", n, msg)
		}
	}
}
