package sema

import (
	"fmt"
	"sort"
	"strings"
	"testing"
)

// TestIndexClasses checks the index kinds and containers of a class with a
// field, a method and a property, and the references to its members.
func TestIndexClasses(t *testing.T) {
	k := checkText(t, "Class Counter\n    Private n As Integer\n    Sub Add(d As Integer)\n        n += d\n    End Sub\n"+
		"    ReadOnly Property Total As Integer\n        Get\n            Return n\n        End Get\n    End Property\n"+
		"End Class\nDim c As Counter = New Counter()\nc.Add(2)\nPrint c.Total\n")
	k.mustClean(t)
	ix := k.res.Index
	name := func(id int) string {
		if id < 0 || id >= len(ix.Decls) {
			return "-"
		}
		return ix.Decls[id].Name
	}
	var decls []string
	for _, d := range ix.Decls {
		decls = append(decls, fmt.Sprintf("%s %s %q @%d:%d in %s", d.Kind, d.Name, d.Type, d.Span.Start.Line, d.Span.Start.Col, name(d.Container)))
	}
	want := []string{
		`class Counter "Counter" @1:7 in -`,
		`field n "Integer" @2:13 in Counter`,
		`method Add "Sub(Integer)" @3:9 in Counter`,
		`parameter d "Integer" @3:13 in Add`,
		`property Total "Integer" @6:23 in Counter`,
		`variable c "Counter" @12:5 in -`,
	}
	sort.Strings(decls)
	sort.Strings(want)
	if got, w := strings.Join(decls, "\n"), strings.Join(want, "\n"); got != w {
		t.Errorf("decls =\n%s\nwant\n%s", got, w)
	}
	var refs []string
	for _, r := range ix.Refs {
		refs = append(refs, fmt.Sprintf("%s@%d:%d", name(r.Decl), r.Span.Start.Line, r.Span.Start.Col))
	}
	if got := strings.Join(refs, " "); got != "n@4:9 d@4:14 n@8:20 Counter@12:10 Counter@12:24 c@13:1 Add@13:3 c@14:7 Total@14:9" {
		t.Errorf("refs = %s", got)
	}
}
