' type_copy: assigning a TYPE copies it; later changes do not affect the copy
Type Point
    x As Integer
    y As Integer
End Type
Dim a As Point
Dim b As Point
a.x = 1: a.y = 2
b = a
b.x = 10
Print a.x; a.y
Print b.x; b.y
a = b
a.y = 99
Print b.y; a.y
