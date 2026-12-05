' type_array_field_of_type: a fixed array field whose elements are TYPEs is copied deeply
Type Point
    x As Integer
    y As Integer
End Type
Type Path
    pts(2) As Point
    count As Integer
End Type
Dim a As Path
Dim b As Path
Dim i As Integer
For i = 0 To 2
    a.pts(i).x = i + 1
    a.pts(i).y = (i + 1) * 10
Next
a.count = 3
b = a
b.pts(1).y = 0
Print a.pts(1).x; a.pts(1).y; b.pts(1).y; b.count
