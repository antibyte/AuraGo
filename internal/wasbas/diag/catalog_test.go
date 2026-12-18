package diag

import (
	"strings"
	"testing"
)

func TestCatalogShape(t *testing.T) {
	if len(Catalog) != 168 {
		t.Fatalf("catalog has %d entries, want 168", len(Catalog))
	}
	warnings := map[Code]bool{"WB3001": true, "WB3002": true, "WB3003": true, "WB3101": true, "WB3204": true, "WB3205": true, "WB3206": true, "WB6003": true}
	prev := Code("")
	for _, e := range Catalog {
		if e.Code <= prev {
			t.Errorf("%s is out of order after %s", e.Code, prev)
		}
		prev = e.Code
		if len(e.Code) != 6 || !strings.HasPrefix(string(e.Code), "WB") {
			t.Errorf("malformed code %q", e.Code)
		}
		want := Error
		if warnings[e.Code] {
			want = Warning
		}
		if e.Severity != want {
			t.Errorf("%s severity = %s, want %s", e.Code, e.Severity, want)
		}
		if got, ok := Lookup(e.Code); !ok || got.Template != e.Template {
			t.Errorf("Lookup(%s) failed", e.Code)
		}
	}
	if _, ok := Lookup("WB1008"); ok {
		t.Error("WB1008 must not exist")
	}
}

func TestCatalogArgs(t *testing.T) {
	cases := []struct {
		code Code
		args string
	}{
		{"WB1001", "char"},
		{"WB1020", "kind"},
		{"WB2010", "name expected got"},
		{"WB2015", "param to from"},
		{"WB3204", "name proc"},
		{"WB2112", ""},
		{"WB2018", "kind name"},
		{"WB9002", "pass detail"},
	}
	for _, c := range cases {
		e, _ := Lookup(c.code)
		if got := strings.Join(e.Args, " "); got != c.args {
			t.Errorf("%s args = %q, want %q", c.code, got, c.args)
		}
	}
}

func TestCatalogTemplatesVerbatim(t *testing.T) {
	cases := []struct {
		code Code
		tmpl string
	}{
		{"WB1007", "The line continuation '_' must be the last character on the line"},
		{"WB1029", "TYPE field '{name}' needs 'As <type>'"},
		{"WB2105", "Converting {from} to {to} may lose data; use {fn}"},
		{"WB2132", "{cast} cannot convert {from} to {to}"},
		{"WB4004", "'{feature}' is only available in QB mode; put '$DIALECT: QB on line 1"},
		{"WB4102", "'{feature}' is not supported in QB mode; open text files FOR INPUT, OUTPUT or APPEND"},
		{"WB4105", "'{feature}' is not supported in QB mode; draw on the visible screen with plain coordinates"},
		{"WB2301", "Error in {instance}: {message}"},
		{"WB3204", "'{name}' is passed ByRef to '{proc}' and is also used there or passed twice; copy-in/copy-out may differ from QBasic"},
		{"WB5004", "Line {line} is longer than {limit} characters"},
		{"WB5008", "The compiler is busy; try again in a moment"},
		{"WB9003", "Internal compiler error: wasm validation failed: {detail}. Please report this bug."},
	}
	for _, c := range cases {
		e, _ := Lookup(c.code)
		if e.Template != c.tmpl {
			t.Errorf("%s template = %q, want %q", c.code, e.Template, c.tmpl)
		}
	}
}
