' arr_ubound_dims: LBound and UBound of every dimension, before and after ReDim of a rank-2 dynamic array
Dim g(,) As String
Print UBound(g, 1); UBound(g, 2)
ReDim g(1 To 3, -1 To 1)
Print LBound(g); UBound(g); LBound(g, 2); UBound(g, 2)
g(3, -1) = "corner"
Print g(3, -1); Len(g(1, 0))
