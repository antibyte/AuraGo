// Package lexer turns WasBas source text into tokens.
package lexer

import (
	"fmt"
	"strings"

	"aurago/internal/wasbas/source"
)

// Kind is a token kind. Keywords lie strictly between keywordBeg and keywordEnd.
type Kind uint16

// Token kinds. String() returns the matching kindNames entry: "EOF", "NEWLINE",
// "IDENT", "INT", "FLOAT", "STRING", "METACMD", operator spellings ("+", "<=",
// "+=", "{", ":=", "#"), "DATATEXT" and keyword names in upper case. The order
// here and in kindNames must match.
const (
	EOF Kind = iota
	NEWLINE
	IDENT
	INT
	FLOAT
	STRING
	METACMD
	PLUS
	MINUS
	STAR
	SLASH
	BACKSLASH
	CARET
	AMP
	EQ
	NE
	LT
	LE
	GT
	GE
	LPAREN
	RPAREN
	COMMA
	SEMI
	COLON
	DOT
	ADDASSIGN
	SUBASSIGN
	MULASSIGN
	DIVASSIGN
	INTDIVASSIGN
	POWASSIGN
	CATASSIGN
	LBRACE
	RBRACE
	COLONEQ
	// HASH and DATATEXT occur in QB files only (P4b Part 0 section 4.1): a '#'
	// that is not a suffix, and an unquoted DATA item.
	HASH
	DATATEXT
	keywordBeg
	AND
	ANDALSO
	AS
	BYREF
	BYVAL
	CALL
	CASE
	CATCH
	CLASS
	CONST
	CONTINUE
	CTYPE
	DATA
	DIM
	DIRECTCAST
	DO
	ELSE
	ELSEIF
	END
	ENUM
	EQV
	ERASE
	EXIT
	FALSE
	FINALLY
	FOR
	FUNCTION
	GOSUB
	GOTO
	IF
	IMP
	IMPLEMENTS
	IMPORT
	INHERITS
	INPUT
	INTERFACE
	IS
	ISNOT
	LET
	LINE
	LINEINPUT
	LOOP
	ME
	MOD
	MYBASE
	NEW
	NEXT
	NOT
	NOTHING
	ON
	OPERATOR
	OPTION
	OPTIONAL
	OR
	ORELSE
	PRESERVE
	PRINT
	PROPERTY
	READ
	REDIM
	RESTORE
	RETURN
	SELECT
	SHARED
	STATIC
	STEP
	STOP
	SUB
	THEN
	THROW
	TO
	TRUE
	TRY
	TRYCAST
	TYPE
	TYPEOF
	UNTIL
	WEND
	WHILE
	XOR
	keywordEnd
	SHL
	SHR
	SHLASSIGN
	SHRASSIGN
	ANDASSIGN
	ORASSIGN
	XORASSIGN
	MODASSIGN
	INTERPOLATED
)

var kindNames = []string{
	"EOF", "NEWLINE", "IDENT", "INT", "FLOAT", "STRING", "METACMD",
	"+", "-", "*", "/", "\x5c", "^", "&",
	"=", "<>", "<", "<=", ">", ">=",
	"(", ")", ",", ";", ":", ".",
	"+=", "-=", "*=", "/=", "\x5c=", "^=", "&=",
	"{", "}", ":=", "#", "DATATEXT",
	"",
	"AND", "ANDALSO", "AS", "BYREF", "BYVAL", "CALL", "CASE", "CATCH", "CLASS", "CONST",
	"CONTINUE", "CTYPE", "DATA", "DIM", "DIRECTCAST", "DO", "ELSE", "ELSEIF", "END", "ENUM",
	"EQV", "ERASE", "EXIT", "FALSE", "FINALLY", "FOR", "FUNCTION", "GOSUB", "GOTO", "IF",
	"IMP", "IMPLEMENTS", "IMPORT", "INHERITS", "INPUT", "INTERFACE", "IS", "ISNOT", "LET", "LINE",
	"LINEINPUT", "LOOP", "ME", "MOD", "MYBASE", "NEW", "NEXT", "NOT", "NOTHING", "ON",
	"OPERATOR", "OPTION", "OPTIONAL", "OR", "ORELSE", "PRESERVE", "PRINT", "PROPERTY", "READ", "REDIM",
	"RESTORE", "RETURN", "SELECT", "SHARED", "STATIC", "STEP", "STOP", "SUB", "THEN", "THROW",
	"TO", "TRUE", "TRY", "TRYCAST", "TYPE", "TYPEOF", "UNTIL", "WEND", "WHILE", "XOR",
	"",
	"<<", ">>", "<<=", ">>=", "And=", "Or=", "Xor=", "Mod=", "INTERPOLATED",
}

// String returns the kind name ("IDENT", "<=", "DIM", ...).
func (k Kind) String() string {
	if int(k) < len(kindNames) && kindNames[k] != "" {
		return kindNames[k]
	}
	return fmt.Sprintf("Kind(%d)", int(k))
}

// IsKeyword reports whether k is a reserved word.
func (k Kind) IsKeyword() bool { return k > keywordBeg && k < keywordEnd }

var keywords = buildKeywords()

func buildKeywords() map[string]Kind {
	m := make(map[string]Kind, int(keywordEnd-keywordBeg))
	for k := keywordBeg + 1; k < keywordEnd; k++ {
		m[strings.ToLower(kindNames[k])] = k
	}
	return m
}

// Keyword returns the keyword kind of word (case-insensitive).
func Keyword(word string) (Kind, bool) {
	k, ok := keywords[strings.ToLower(word)]
	return k, ok
}

// Token is one lexical token. Text is the source text as written (keywords keep
// their spelling; strings hold the decoded value; numbers exclude the suffix;
// METACMD holds the comment text after the quote, trimmed; DATATEXT holds the
// trimmed raw item). Suffix is 0 or one of
// '%', '&', '!', '#', '$'; Span covers the suffix.
type Token struct {
	Kind   Kind
	Span   source.Span
	Text   string
	Suffix byte
}

// FormatTokens writes one line per token: "<line>:<col> <KIND> <text quoted with %q>".
func FormatTokens(toks []Token) string {
	var b strings.Builder
	for _, t := range toks {
		fmt.Fprintf(&b, "%d:%d %s %q\n", t.Span.Start.Line, t.Span.Start.Col, t.Kind, t.Text)
	}
	return b.String()
}
