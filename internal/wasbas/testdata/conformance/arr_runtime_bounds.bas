' arr_runtime_bounds: fixed arrays may have bounds computed at run time
Dim n As Integer = 4
Dim a(n * 2) As Integer
Dim b(n To n + 2) As Double
Print UBound(a)
Print LBound(b); UBound(b)
b(n + 1) = 2.5
Print b(5)
