' type_array_of: an array of TYPE values; each element is its own struct
Type Point
    x As Integer
    y As Integer
End Type
Dim pts(3) As Point
Dim i As Integer
Dim sx As Integer
For i = 0 To 3
    pts(i).x = i
    pts(i).y = i * i
Next
pts(0) = pts(3)
pts(3).x = -1
For i = 0 To 3
    Print pts(i).x; pts(i).y; "|";
Next
Print
For i = 0 To 3
    sx += pts(i).x
Next
Print sx
