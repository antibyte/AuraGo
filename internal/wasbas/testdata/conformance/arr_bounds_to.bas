' arr_bounds_to: explicit lower bounds, including negative ones
Dim a(1 To 5) As Integer
Dim b(-2 To 2) As String
Dim i As Integer
For i = -2 To 2
    b(i) = "b" & i
Next
Print LBound(a); UBound(a)
Print LBound(b); UBound(b)
Print b(-2); b(0); b(2)
