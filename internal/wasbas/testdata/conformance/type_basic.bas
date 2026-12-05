' type_basic: TYPE fields start at their defaults and are read and written with .
Type Point
    x As Integer
    y As Integer
End Type
Dim p As Point
Print p.x; p.y
p.x = 3
p.y = -4
Print p.x; p.y
Print p.x * p.x + p.y * p.y
