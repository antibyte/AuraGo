package format

import (
	"strings"

	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/lexer"
	"aurago/internal/wasbas/source"
)

// sameTokens re-lexes out and compares its tokens with those of norm (rule 6).
// Kinds, suffixes and texts must match, with keywords and identifiers compared
// case-insensitively. NEWLINE tokens are ignored. Lexer errors in out fail.
func sameTokens(path, norm, out string) bool {
	a, _ := lexer.Tokenize(source.NewFileSet().Add(path, norm))
	b, bd := lexer.Tokenize(source.NewFileSet().Add(path, out))
	if diag.HasErrors(bd) {
		return false
	}
	a, b = withoutNewlines(a), withoutNewlines(b)
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		x, y := a[i], b[i]
		if x.Kind != y.Kind || x.Suffix != y.Suffix {
			return false
		}
		if x.Kind == lexer.IDENT || x.Kind.IsKeyword() {
			if strings.ToLower(x.Text) != strings.ToLower(y.Text) {
				return false
			}
		} else if x.Text != y.Text {
			return false
		}
	}
	return true
}

// withoutNewlines drops the NEWLINE tokens of ts (in place).
func withoutNewlines(ts []lexer.Token) []lexer.Token {
	out := ts[:0]
	for _, t := range ts {
		if t.Kind != lexer.NEWLINE {
			out = append(out, t)
		}
	}
	return out
}
