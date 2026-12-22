package lexer

import (
	"sort"
	"strings"
	"testing"
)

func TestCanonicalSpelling(t *testing.T) {
	n := 0
	for k := keywordBeg + 1; k < keywordEnd; k++ {
		s, ok := CanonicalSpelling(k)
		if !ok || !strings.EqualFold(s, kindNames[k]) {
			t.Errorf("CanonicalSpelling(%s) = %q, %v", k, s, ok)
		}
		if got, ok := Keyword(s); !ok || got != k {
			t.Errorf("Keyword(%q) = %v, %v, want %s", s, got, ok, k)
		}
		n++
	}
	if n != 80 || len(spellings) != 80 {
		t.Errorf("%d keyword kinds and %d spellings, want 80", n, len(spellings))
	}
	want := map[Kind]string{ANDALSO: "AndAlso", BYVAL: "ByVal", ELSEIF: "ElseIf", END: "End", GOTO: "GoTo", LINEINPUT: "LineInput", ORELSE: "OrElse", REDIM: "ReDim",
		CTYPE: "CType", DIRECTCAST: "DirectCast", ISNOT: "IsNot", MYBASE: "MyBase", TRYCAST: "TryCast", TYPEOF: "TypeOf"}
	for k, s := range want {
		if got, _ := CanonicalSpelling(k); got != s {
			t.Errorf("CanonicalSpelling(%s) = %q, want %q", k, got, s)
		}
	}
	for _, k := range []Kind{EOF, IDENT, PLUS, keywordBeg, keywordEnd} {
		if s, ok := CanonicalSpelling(k); ok {
			t.Errorf("CanonicalSpelling(%s) = %q, want not a keyword", k, s)
		}
	}
}

func TestKeywords(t *testing.T) {
	kw := Keywords()
	if len(kw) != 93 || kw[0] != "AddHandler" || kw[len(kw)-1] != "Yield" {
		t.Fatalf("Keywords() = %v", kw)
	}
	if !sort.SliceIsSorted(kw, func(i, j int) bool { return strings.ToLower(kw[i]) < strings.ToLower(kw[j]) }) {
		t.Errorf("not sorted case-insensitively: %v", kw)
	}
}
