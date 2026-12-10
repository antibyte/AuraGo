package source

import "strings"

// Dialect is the language dialect of one file (P4b-3). The zero value is the
// modern dialect that the handbook describes.
type Dialect uint8

const (
	// DialectModern is the default dialect.
	DialectModern Dialect = iota
	// DialectQB is the QBasic dialect, selected by '$DIALECT: QB on line 1.
	DialectQB
)

// String returns "modern" or "qb".
func (d Dialect) String() string {
	if d == DialectQB {
		return "qb"
	}
	return "modern"
}

// DetectDialect reads the '$DIALECT metacommand on line 1 of text (P4b Part 0
// section 4.1). Line 1 ends at the first LF, without a trailing CR; a UTF-8
// byte order mark and leading blanks are skipped. The line must be "'",
// optional spaces, "$DIALECT" in any case, optional blanks, ":", optional
// blanks, one word W and optional blanks. W "QB" gives (DialectQB, true); W
// "MODERN" or "DEFAULT" gives (DialectModern, true). Any other line gives
// (DialectModern, false); the parser reports a bad W.
func DetectDialect(text string) (Dialect, bool) {
	line := text
	if i := strings.IndexByte(line, '\n'); i >= 0 {
		line = line[:i]
	}
	line = strings.TrimSuffix(line, "\r")
	line = strings.TrimPrefix(line, "\xef\xbb\xbf")
	rest, ok := strings.CutPrefix(strings.TrimLeft(line, " \t"), "'")
	if !ok {
		return DialectModern, false
	}
	rest = strings.TrimLeft(rest, " ")
	const meta = "$DIALECT"
	if len(rest) < len(meta) || !strings.EqualFold(rest[:len(meta)], meta) {
		return DialectModern, false
	}
	rest, ok = strings.CutPrefix(strings.TrimLeft(rest[len(meta):], " \t"), ":")
	if !ok {
		return DialectModern, false
	}
	switch strings.ToUpper(strings.Trim(rest, " \t")) {
	case "QB":
		return DialectQB, true
	case "MODERN", "DEFAULT":
		return DialectModern, true
	}
	return DialectModern, false
}
