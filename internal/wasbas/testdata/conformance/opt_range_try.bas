' opt_range_try: the off-by-one loop inside Try is caught, and a counter at the Integer limit still raises 6
' expect-error: 6 @ 14
Option Checked On
Dim v(1 To 3) As Integer
Dim i As Integer
Try
    For i = LBound(v) To UBound(v) + 1
        v(i) = i * 10
    Next
Catch e As RuntimeError
    Print "caught " & e.Number
End Try
Print v(1) + v(2) + v(3)
For i = 2147483646 To 2147483647
    Print i
Next
