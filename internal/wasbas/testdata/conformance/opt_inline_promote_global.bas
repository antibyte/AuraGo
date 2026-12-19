' opt_inline_promote_global: module variables touched only by inlined Subs, an uncalled Sub
' expect-error: 9 @ 14
Dim acc As String
Dim cnt As Integer
Sub Add(x As String)
  acc = acc + x
  cnt = cnt + 1
End Sub
Sub Unused()
  Print acc
End Sub
Sub Check(n As Integer)
  Dim a(3) As Integer
  a(n) = cnt
End Sub
Dim i As Integer
For i = 1 To 5
  Add Chr$(64 + i)
Next
Print acc, cnt
Check 2
Print "ok"
Check 4
Print "not reached"
