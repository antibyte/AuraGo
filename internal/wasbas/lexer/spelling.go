package lexer

import (
	"sort"
	"strings"
)

// spellings holds the display spelling of every keyword kind.
var spellings = map[Kind]string{
	AND: "And", ANDALSO: "AndAlso", AS: "As", BYREF: "ByRef", BYVAL: "ByVal",
	CALL: "Call", CASE: "Case", CLASS: "Class", CONST: "Const", CONTINUE: "Continue",
	DATA: "Data", DIM: "Dim", DO: "Do", ELSE: "Else", ELSEIF: "ElseIf",
	END: "End", ENUM: "Enum", EQV: "Eqv", ERASE: "Erase", EXIT: "Exit",
	FALSE: "False", FOR: "For", FUNCTION: "Function", GOSUB: "GoSub", GOTO: "GoTo",
	IF: "If", IMP: "Imp", IMPORT: "Import", INPUT: "Input", IS: "Is",
	LET: "Let", LINE: "Line", LINEINPUT: "LineInput", LOOP: "Loop", MOD: "Mod",
	NEXT: "Next", NOT: "Not", ON: "On", OPTION: "Option", OPTIONAL: "Optional",
	OR: "Or", ORELSE: "OrElse", PRESERVE: "Preserve", PRINT: "Print", READ: "Read",
	REDIM: "ReDim", RESTORE: "Restore", RETURN: "Return", SELECT: "Select", SHARED: "Shared",
	STATIC: "Static", STEP: "Step", STOP: "Stop", SUB: "Sub", THEN: "Then",
	TO: "To", TRUE: "True", TRY: "Try", TYPE: "Type", UNTIL: "Until",
	WEND: "Wend", WHILE: "While", XOR: "Xor",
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
	out := make([]string, 0, len(spellings))
	for k := keywordBeg + 1; k < keywordEnd; k++ {
		if s, ok := spellings[k]; ok {
			out = append(out, s)
		}
	}
	sort.Slice(out, func(i, j int) bool { return strings.ToLower(out[i]) < strings.ToLower(out[j]) })
	return out
}
