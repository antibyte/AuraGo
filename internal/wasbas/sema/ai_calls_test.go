package sema

import (
	"fmt"
	"sort"
	"testing"

	"aurago/internal/wasbas/ast"
)

// TestUnderstandSets checks the tool sets of Understand calls (K6): numbers in
// first-use order, a shared k for an identical list, duplicates dropped, the
// rewrite to the Private procedure and the decoders of the intrinsics.
func TestUnderstandSets(t *testing.T) {
	src := "' A.\nTool Sub A(x As String)\nEnd Sub\n' B.\nTool Sub B(x As String)\nEnd Sub\n' C.\nTool Sub C(x As String)\nEnd Sub\n" +
		"Type Rec\n    Name As String\nEnd Type\n" +
		"Dim u As Understanding\nDim r As Rec\n" +
		"u = Understand(\"t\", B, A)\n" +
		"u = Understand(\"t\", A, B)\n" +
		"u = Understand(\"t\", B, A, B)\n" +
		"u = Understand(\"t\", C)\n" +
		"u = Understand(\"t\")\n" +
		"Dim ok As Boolean = Extract(\"t\", r)\n"
	res := CheckSource("main.bas", src, DefaultOptions())
	for _, d := range res.Diags {
		if d.Severity == 1 || d.Code != "WB3001" {
			t.Fatalf("diagnostic %s %s", d.Code, d.Message)
		}
	}
	ai := res.Program.Ai
	if ai == nil || fmt.Sprint(ai.Sets) != "[[1 2 3] [2 1] [1 2] [3]]" || len(ai.SetJSON) != 4 {
		t.Fatalf("sets: %+v", ai)
	}
	var ks []int
	for node, call := range res.Info.Calls {
		cx, ok := node.(*ast.CallExpr)
		if !ok || call.Kind != CallUser || call.Proc == nil || call.Proc.Name != "__AiUnderstand" {
			continue
		}
		lit := call.Args[1]
		v, isConst := res.Info.Consts[lit]
		if !isConst || cx == nil {
			t.Fatalf("k of %s is no constant", call.Proc.Name)
		}
		ks = append(ks, int(v.I))
	}
	sort.Ints(ks)
	if fmt.Sprint(ks) != "[0 1 1 2 3]" { // 0: the call inside Understand itself
		t.Fatalf("rewritten calls: %v", ks)
	}
	kinds := map[AiDecodeKind]int{}
	for _, call := range res.Info.Calls {
		if call.Ai != nil {
			kinds[call.Ai.Kind]++
		}
	}
	if kinds[AiDecodeUnderstanding] == 0 || kinds[AiDecodeRecord] == 0 || kinds[AiSchemaOf] == 0 || len(ai.Records) != 1 {
		t.Errorf("decoders: %v records %d", kinds, len(ai.Records))
	}
}
