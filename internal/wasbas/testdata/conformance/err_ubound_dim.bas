' err_ubound_dim: LBound/UBound with a dimension outside 1..rank raise error 9
' expect-error: 9 @ 6
Dim a(4) As Integer
Dim d As Integer = 1
Print UBound(a, d)
Print UBound(a, d + 1)
