package sema

import "testing"

func TestDailySyntaxErrors(t *testing.T) {
	cases := []struct{ src, code string }{
		{"For i As Integer = 1 To 2\nNext i\nPrint i\n", "WB2001"},
		{"For i As String = \"a\" To \"b\"\nNext i\n", "WB2115"},
		{"Dim n As Integer = If(\"bad\", 1, 2)\n", "WB2106"},
		{"Dim n As Integer = If(True, 1, \"bad\")\n", "WB2104"},
		{"Dim n As Integer = 1 << 2.5\n", "WB2102"},
		{"Class Box\nPublic Value As Integer\nEnd Class\nDim b As Box = New Box With {.Missing = 2}\n", "WB2122"},
	}
	for _, tc := range cases {
		t.Run(tc.code, func(t *testing.T) {
			got := checkText(t, tc.src)
			for _, d := range got.all {
				if string(d.Code) == tc.code {
					return
				}
			}
			t.Fatalf("want %s, got %s", tc.code, messages(got.all))
		})
	}
}
