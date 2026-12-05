' arr_3d: a three-dimensional Long array with mixed bounds
Dim cube(1 To 2, 0 To 2, 3) As Long
Dim i As Integer, j As Integer, k As Integer
Dim total As Long
For i = 1 To 2
    For j = 0 To 2
        For k = 0 To 3
            cube(i, j, k) = i * 100 + j * 10 + k
            total += cube(i, j, k)
        Next
    Next
Next
Print total
Print cube(2, 1, 3)
Print UBound(cube, 3); LBound(cube, 1)
