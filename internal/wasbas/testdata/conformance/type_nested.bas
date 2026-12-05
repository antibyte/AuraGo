' type_nested: a TYPE that contains TYPEs is copied deeply
Type Point
    x As Integer
    y As Integer
End Type
Type Rect
    tl As Point
    br As Point
    name As String
End Type
Dim r As Rect
Dim s As Rect
r.tl.x = 1: r.tl.y = 2: r.br.x = 5: r.br.y = 7: r.name = "box"
s = r
s.br.x = 50
s.name = "copy"
Print r.br.x; " "; r.name
Print s.br.x; " "; s.name
Print (r.br.x - r.tl.x) * (r.br.y - r.tl.y)
