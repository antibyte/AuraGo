package source

import "testing"

// TestDetectDialect checks the line-1 rule of P4b Part 0 section 4.1 and the
// dialect that Add and AddWithDialect store.
func TestDetectDialect(t *testing.T) {
	cases := []struct {
		text string
		want Dialect
		ok   bool
	}{
		{"'$DIALECT: QB\nPRINT 1\n", DialectQB, true},
		{"'$dialect:Modern\r\nPrint 1\r\n", DialectModern, true},
		{"\xef\xbb\xbf \t' $Dialect :  qb  \nx = 1\n", DialectQB, true},
		{"Print 1\n'$DIALECT: QB\n", DialectModern, false},
	}
	for _, c := range cases {
		if d, ok := DetectDialect(c.text); d != c.want || ok != c.ok {
			t.Errorf("DetectDialect(%q) = %v, %v; want %v, %v", c.text, d, ok, c.want, c.ok)
		}
	}
	fs := NewFileSet()
	if f := fs.Add("a.bas", "'$DIALECT: QB\n"); f.Dialect != DialectQB || f.Dialect.String() != "qb" {
		t.Errorf("Add: dialect %v", f.Dialect)
	}
	if f := fs.AddWithDialect("b.bas", "PRINT 1\n", DialectQB); f.Dialect != DialectQB {
		t.Errorf("AddWithDialect without a metacommand: dialect %v, want qb", f.Dialect)
	}
	if f := fs.AddWithDialect("c.bas", "'$DIALECT: MODERN\n", DialectQB); f.Dialect != DialectModern || f.Dialect.String() != "modern" {
		t.Errorf("AddWithDialect with '$DIALECT: MODERN: dialect %v, want modern", f.Dialect)
	}
}
