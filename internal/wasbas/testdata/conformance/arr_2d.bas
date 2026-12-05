' arr_2d: a two-dimensional array with LBound/UBound per dimension
Dim m(2, 3) As Integer
Dim r As Integer
Dim c As Integer
For r = 0 To 2
    For c = 0 To 3
        m(r, c) = r * 10 + c
    Next
Next
For r = 0 To 2
    For c = 0 To 3
        Print m(r, c);
    Next
    Print
Next
Print UBound(m, 1); UBound(m, 2); LBound(m, 2)
