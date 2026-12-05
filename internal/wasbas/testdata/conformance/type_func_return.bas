' type_func_return: a Function returns a TYPE value, by Return or through its result variable
Type Point
    x As Double
    y As Double
End Type
Function MakePoint(x As Double, y As Double) As Point
    Dim p As Point
    p.x = x
    p.y = y
    Return p
End Function
Function Mid2(a As Point, b As Point) As Point
    Mid2.x = (a.x + b.x) / 2
    Mid2.y = (a.y + b.y) / 2
End Function
Dim m As Point
m = Mid2(MakePoint(0, 0), MakePoint(3, 5))
Print m.x; m.y
