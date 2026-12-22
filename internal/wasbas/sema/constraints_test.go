package sema

import (
	"strings"
	"testing"

	"aurago/internal/wasbas/diag"
)

func TestGenericConstraints(t *testing.T) {
	good := checkText(t, `Class Box
End Class
Function Id(Of T As Class)(x As T) As T
Return x
End Function
Dim b As New Box
Dim c = Id(b)`)
	good.mustClean(t)
	bad := checkText(t, `Function Id(Of T As Class)(x As T) As T
Return x
End Function
Print Id(1)`)
	if !strings.Contains(codes(bad.all, diag.Error), "WB2222") {
		t.Fatalf("expected constraint error, got %s", messages(bad.all))
	}
}

func TestImportAlias(t *testing.T) {
	ds, _ := moduleDiags(map[string]string{
		"src/main.bas": "Import U = Util\nPrint U.Answer\n",
		"src/util.bas": "Public Const Answer = 42\n",
	})
	if ds != "" {
		t.Fatal(ds)
	}
}
