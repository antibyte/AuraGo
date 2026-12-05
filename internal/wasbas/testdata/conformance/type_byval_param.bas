' type_byval_param: a ByVal TYPE parameter is a copy, so the caller's value is unchanged
Type Point
    x As Integer
    y As Integer
End Type
Sub Move(p As Point)
    p.x += 100
    Print "inside"; p.x
End Sub
Function SumOf(p As Point) As Integer
    Return p.x + p.y
End Function
Dim q As Point
q.x = 1: q.y = 2
Move q
Print "outside"; q.x
Print SumOf(q)
