package lexer

import (
	"sort"
	"strings"
)

// spellings holds the display spelling of every keyword kind.
var spellings = map[Kind]string{
	AND: "And", ANDALSO: "AndAlso", AS: "As", BYREF: "ByRef", BYVAL: "ByVal",
	CALL: "Call", CASE: "Case", CATCH: "Catch", CLASS: "Class", CONST: "Const",
	CONTINUE: "Continue", CTYPE: "CType", DATA: "Data", DIM: "Dim", DIRECTCAST: "DirectCast",
	DO: "Do", ELSE: "Else", ELSEIF: "ElseIf", END: "End", ENUM: "Enum",
	EQV: "Eqv", ERASE: "Erase", EXIT: "Exit", FALSE: "False", FINALLY: "Finally",
	FOR: "For", FUNCTION: "Function", GOSUB: "GoSub", GOTO: "GoTo", IF: "If",
	IMP: "Imp", IMPLEMENTS: "Implements", IMPORT: "Import", INHERITS: "Inherits", INPUT: "Input",
	INTERFACE: "Interface", IS: "Is", ISNOT: "IsNot", LET: "Let", LINE: "Line",
	LINEINPUT: "LineInput", LOOP: "Loop", ME: "Me", MOD: "Mod", MYBASE: "MyBase",
	NEW: "New", NEXT: "Next", NOT: "Not", NOTHING: "Nothing", ON: "On",
	OPERATOR: "Operator", OPTION: "Option", OPTIONAL: "Optional", OR: "Or", ORELSE: "OrElse",
	PRESERVE: "Preserve", PRINT: "Print", PROPERTY: "Property", READ: "Read", REDIM: "ReDim",
	RESTORE: "Restore", RETURN: "Return", SELECT: "Select", SHARED: "Shared", STATIC: "Static",
	STEP: "Step", STOP: "Stop", SUB: "Sub", THEN: "Then", THROW: "Throw",
	TO: "To", TRUE: "True", TRY: "Try", TRYCAST: "TryCast", TYPE: "Type",
	TYPEOF: "TypeOf", UNTIL: "Until", WEND: "Wend", WHILE: "While", XOR: "Xor",
}

// CanonicalSpelling returns the display spelling of keyword kind k ("Dim", "End",
// "AndAlso", "ByVal", ...) and false if k is not a keyword.
func CanonicalSpelling(k Kind) (string, bool) {
	if !k.IsKeyword() {
		return "", false
	}
	s, ok := spellings[k]
	return s, ok
}

// Keywords returns every keyword's canonical spelling, sorted case-insensitively.
func Keywords() []string {
	return KeywordsForDialect(false)
}

// KeywordsForDialect includes modern contextual words only in modern files.
func KeywordsForDialect(qb bool) []string {
	var out []string
	// Contextual words are offered by the editor and LSP even though the
	// lexer can also read them as user-defined names.
	if !qb {
		out = []string{"AddHandler", "AddressOf", "Async", "Await", "Delegate", "Event", "Iterator", "Namespace", "RaiseEvent", "RemoveHandler", "Using", "With", "Yield"}
	}
	for k := keywordBeg + 1; k < keywordEnd; k++ {
		if s, ok := spellings[k]; ok {
			out = append(out, s)
		}
	}
	sort.Slice(out, func(i, j int) bool { return strings.ToLower(out[i]) < strings.ToLower(out[j]) })
	return out
}
