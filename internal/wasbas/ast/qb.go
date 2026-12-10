package ast

import "strings"

// The QB nodes of P4b (Part 0 section 5). The parser builds them only for
// files whose dialect is QB.

// DefTypeStmt is DEFINT/DEFLNG/DEFSNG/DEFDBL/DEFSTR (QB).
type DefTypeStmt struct {
	Base
	Type   byte // '%' DEFINT, '&' DEFLNG, '!' DEFSNG, '#' DEFDBL, '$' DEFSTR
	Ranges []LetterRange
}

// LetterRange is one letter range of a DEF statement; From <= To, lower case.
type LetterRange struct{ From, To byte }

// GoSubStmt is GOSUB label (QB). A line number label has Name "100".
type GoSubStmt struct {
	Base
	Label *Ident
}

// GoSubReturnStmt is RETURN [label] in a QB file.
type GoSubReturnStmt struct {
	Base
	Label *Ident // nil for a plain RETURN
}

// OnGoToStmt is ON expr GOTO|GOSUB l1, l2, ... (QB).
type OnGoToStmt struct {
	Base
	Index  Expr
	GoSub  bool
	Labels []*Ident
}

// OnErrorStmt is ON [LOCAL] ERROR GOTO label|0 or ON ERROR RESUME NEXT (QB).
type OnErrorStmt struct {
	Base
	Label      *Ident // nil for GOTO 0 and RESUME NEXT
	ResumeNext bool
}

// ResumeStmt is RESUME, RESUME 0, RESUME NEXT or RESUME label (QB).
type ResumeStmt struct {
	Base
	Next  bool
	Label *Ident // nil unless RESUME label
}

// ErrorStmt is ERROR n (QB).
type ErrorStmt struct {
	Base
	Number Expr
}

// DeclareStmt is DECLARE SUB|FUNCTION (QB); sema checks it against the definition.
type DeclareStmt struct {
	Base
	Function  bool
	Name      *Ident
	Params    []*Param
	HasParams bool // a parameter list was written
}

// SharedStmt is SHARED inside a SUB or FUNCTION (QB).
type SharedStmt struct {
	Base
	Vars []*DimVar
}

// SwapStmt is SWAP a, b (QB).
type SwapStmt struct {
	Base
	A, B Expr
}

// MidAssignStmt is MID$(target, start[, length]) = value (QB).
type MidAssignStmt struct {
	Base
	Target Expr
	Start  Expr
	Length Expr // nil: to the end
	Value  Expr
}

// WriteStmt is WRITE [#file,] items (QB). File is nil for the console (P4c sets it).
type WriteStmt struct {
	Base
	File  Expr
	Items []Expr
}

// QBCallStmt is a QB statement that the parser turned into a call of a private
// prelude procedure (P4c graphics and sound). Args are complete, in parameter
// order; omitted QB arguments are IntLit/FloatLit constants with the span of the word.
type QBCallStmt struct {
	Base
	Word   string // upper case: "LINE", "PSET", "SOUND"
	Module string // "qbscreen" or "qbsound"
	Proc   string // e.g. "__QbLine"
	Args   []Expr
}

// OpenStmt is OPEN name FOR mode AS [#]number (QB, P4c J2). Mode is the
// wb_io.open mode: 1 INPUT, 2 OUTPUT, 3 APPEND.
type OpenStmt struct {
	Base
	Name   Expr
	Mode   int
	Number Expr
}

// CloseStmt is CLOSE [[#]n {, [#]n}] (QB, P4c J2). No Numbers closes every
// file.
type CloseStmt struct {
	Base
	Numbers []Expr
}

// KillStmt is KILL name (QB, P4c J2).
type KillStmt struct {
	Base
	Name Expr
}

// QBNeed bits of File.QBNeeds (P4c): QBNeedScreen for SCREEN, PSET, PRESET,
// graphics LINE, CIRCLE, PAINT, DRAW, PALETTE and POINT; QBNeedSound for
// SOUND and PLAY.
const (
	QBNeedScreen uint32 = 1 << iota
	QBNeedSound
)

func (*DefTypeStmt) stmtNode() {}

func (*GoSubStmt) stmtNode() {}

func (*GoSubReturnStmt) stmtNode() {}

func (*OnGoToStmt) stmtNode() {}

func (*OnErrorStmt) stmtNode() {}

func (*ResumeStmt) stmtNode() {}

func (*ErrorStmt) stmtNode() {}

func (*DeclareStmt) stmtNode() {}

func (*SharedStmt) stmtNode() {}

func (*SwapStmt) stmtNode() {}

func (*MidAssignStmt) stmtNode() {}

func (*WriteStmt) stmtNode() {}

func (*QBCallStmt) stmtNode() {}

func (*OpenStmt) stmtNode() {}

func (*CloseStmt) stmtNode() {}

func (*KillStmt) stmtNode() {}

// inspectQB visits the children of the QB nodes in declaration order.
func inspectQB(n Node, f func(Node) bool) {
	switch n := n.(type) {
	case *GoSubStmt:
		Inspect(n.Label, f)
	case *GoSubReturnStmt:
		Inspect(n.Label, f)
	case *OnGoToStmt:
		Inspect(n.Index, f)
		each(n.Labels, f)
	case *OnErrorStmt:
		Inspect(n.Label, f)
	case *ResumeStmt:
		Inspect(n.Label, f)
	case *ErrorStmt:
		Inspect(n.Number, f)
	case *DeclareStmt:
		Inspect(n.Name, f)
		each(n.Params, f)
	case *SharedStmt:
		each(n.Vars, f)
	case *SwapStmt:
		Inspect(n.A, f)
		Inspect(n.B, f)
	case *MidAssignStmt:
		Inspect(n.Target, f)
		Inspect(n.Start, f)
		Inspect(n.Length, f)
		Inspect(n.Value, f)
	case *WriteStmt:
		Inspect(n.File, f)
		each(n.Items, f)
	case *QBCallStmt:
		each(n.Args, f)
	case *OpenStmt:
		Inspect(n.Name, f)
		Inspect(n.Number, f)
	case *CloseStmt:
		each(n.Numbers, f)
	case *KillStmt:
		Inspect(n.Name, f)
	}
}

// letterRangesText formats DefTypeStmt.Ranges for Fprint: "a-z,i".
func letterRangesText(rs []LetterRange) string {
	parts := make([]string, len(rs))
	for i, r := range rs {
		parts[i] = string(rune(r.From))
		if r.To != r.From {
			parts[i] += "-" + string(rune(r.To))
		}
	}
	return strings.Join(parts, ",")
}
