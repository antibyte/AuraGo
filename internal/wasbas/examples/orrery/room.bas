' room.bas - the study around the orrery: a round mahogany table under the lamp, a dark floor,
' panelled walls and a bookshelf on the west wall. The north wall is in night.bas. The books'
' sizes and colours come from the demo's own LCG, so every run builds the same room.

Import paint

Public Dim rng As Integer = 1874
Dim bookMaster(5) As Integer
Dim leather() As Integer = {RGB(112, 30, 28), RGB(36, 72, 46), RGB(34, 42, 80), RGB(150, 104, 60), RGB(30, 28, 26), RGB(168, 132, 52)}
Public Dim walnut As Integer = RGB(106, 57, 34)
Public Dim darkWood As Integer = RGB(48, 24, 19)
Public Dim plaster As Integer = RGB(49, 88, 98)
Public Dim brass As Integer = RGB(226, 170, 82)

' NextRandom is the demo's own LCG (no Rnd): 0 .. span - 1.
Public Function NextRandom(span As Integer) As Integer
    rng = rng * 1103515245 + 12345
    Return ((rng \ 65536) And 32767) Mod span
End Function

' Ease is smoothstep on u clamped to 0..1.
Public Function Ease(u As Double) As Double
    Dim v As Double = Max(0.0, Min(1.0, u))
    Return v * v * (3 - 2 * v)
End Function

' Box makes a cube sx x sy x sz centred at x, y, z with colour c and roughness rough.
Public Function Box(x As Double, y As Double, z As Double, sx As Double, sy As Double, sz As Double, c As Integer, rough As Double) As Integer
    Dim e As Integer = CreateCube()
    ScaleEntity e, sx, sy, sz
    PositionEntity e, x, y, z
    EntityColor e, c
    EntityPBR e, 0, rough
    Return e
End Function

Dim gr(255) As Integer
' PaintTable paints the 256 x 64 mahogany: long grain along x that sways with y, a faint figure from a
' second, skewed read of the grain and fine fibres, from RGB(70, 28, 16) to RGB(118, 50, 28). It tiles.
Function PaintTable() As Integer
    Dim img As Integer = CreateImage(256, 64)
    Dim x, y, t, f, sway As Integer
    Prepare
    For x = 0 To 255
        gr(x) = Max(0, Min(255, ((G1(759, 32, x) * 4 + G1(780, 8, x) * 3 + G1(820, 2, x) * 3) \ 10 - 128) * 2 + 128))
    Next
    Ramp 0, 255, 70, 28, 16, 118, 50, 28
    For y = 0 To 63
        sway = G1(759, 32, y * 4) \ 6
        For x = 0 To 255
            t = (gr((x + sway) And 255) * 5 + gr((x \ 3 + y) And 255) * 3) \ 8
            f = rt((x * 7 + y * 13) And 1023) \ 32
            SetPixel img, x, y, RGB(pr(t) - f, pg(t) - f \ 2, pb(t) - f \ 3)
        Next
    Next
    Return CreateTexture(img)
End Function

' A shared leather binding per colour, with gilt bands and a small spine label.
Function Binding(c As Integer) As Integer
    Dim img As Integer = CreateImage(16, 64)
    Dim x, y, ink As Integer
    For y = 0 To 63
        For x = 0 To 15
            ink = c
            If x < 2 OrElse x > 13 Then ink = darkWood
            If y = 4 OrElse y = 7 OrElse y = 54 OrElse y = 58 Then ink = brass
            If x > 2 AndAlso x < 13 AndAlso y >= 13 AndAlso y < 25 Then
                ink = darkWood
                If y = 13 OrElse y = 24 OrElse (x > 4 AndAlso x < 11 AndAlso (y = 17 OrElse y = 20)) Then ink = brass
            End If
            SetPixel img, x, y, ink
        Next
    Next
    Return CreateTexture(img)
End Function

' BuildTable: a round top 2.2 m across whose surface is y = 0 (the orrery stands on it), a brass band
' under its edge, a pedestal, and a foot on the floor at y = -0.76.
Sub BuildTable()
    Dim tex As Integer = PaintTable()
    Dim e As Integer
    TextureRepeat tex, 2, 1
    e = CreateCylinder(72)
    ScaleEntity e, 2.2, 0.05, 2.2
    PositionEntity e, 0, -0.025, 0
    EntityTexture e, tex
    EntityPBR e, 0, 0.3
    e = CreateCylinder(72)
    ScaleEntity e, 2.23, 0.016, 2.23
    PositionEntity e, 0, -0.06, 0
    EntityColor e, RGB(226, 178, 92)
    EntityPBR e, 1, 0.3
    e = CreateCylinder(32)
    ScaleEntity e, 0.2, 0.64, 0.2
    PositionEntity e, 0, -0.4, 0
    EntityTexture e, tex
    e = CreateCylinder(40)
    ScaleEntity e, 0.9, 0.06, 0.9
    PositionEntity e, 0, -0.729, 0
    EntityTexture e, tex
End Sub

' BuildShelf: walnut uprights and four boards on the west wall; the lower three hold leather books of
' six colours, about 38 a board with a gap now and then. One book of each colour is made; the others
' are copies that share its paint.
Sub BuildShelf()
    Dim e, b, s As Integer
    Dim y, z, w, h As Double
    For b = 0 To 5
        bookMaster(b) = 0
    Next
    e = Box(-3.04, 0.6, -1.36, 0.32, 2.72, 0.05, walnut, 0.6)
    e = Box(-3.04, 0.6, 1.36, 0.32, 2.72, 0.05, walnut, 0.6)
    For s = 0 To 3
        y = -0.3 + 0.6 * s
        e = Box(-3.04, y - 0.015, 0, 0.32, 0.03, 2.67, walnut, 0.6)
        z = -1.31
        Do While s < 3 AndAlso z < 1.26
            w = 0.04 + NextRandom(36) / 1000
            h = 0.2 + NextRandom(14) / 100
            b = NextRandom(6)
            If NextRandom(12) = 0 Then
                z += 0.07
            Else
                If bookMaster(b) = 0 Then
                    e = Box(0, 0, 0, 1, 1, 1, RGB(255, 255, 255), 0.75)
                    EntityTexture e, Binding(leather(b))
                    bookMaster(b) = e
                Else
                    e = CopyEntity(bookMaster(b))
                End If
                ScaleEntity e, 0.21, h, w
                PositionEntity e, -3.08, y + h / 2 + 0.001, z + w / 2
                z += w + 0.004
            End If
        Loop
    Next
End Sub

' Recessed walnut panels, a brass fillet and a projecting ledge along all four walls.
Sub Panelling()
    Dim img As Integer = CreateImage(64, 64)
    Dim x, y, edge, t, tex, e, side As Integer
    For y = 0 To 63
        For x = 0 To 63
            edge = Min(Min(x, 63 - x), Min(y, 63 - y))
            t = 75 + rt((x * 19 + y \ 9) And 1023) \ 10
            If edge < 5 Then t += 26
            If edge = 5 OrElse edge = 9 Then t = 158
            If edge = 6 OrElse edge = 7 Then t = 42
            SetPixel img, x, y, RGB(t, t * 5 \ 9, t \ 3)
        Next
    Next
    tex = CreateTexture(img)
    TextureRepeat tex, 10, 1
    For side = -1 To 1 Step 2
        e = Box(0, -0.39, side * 3.17, 6.4, 0.74, 0.08, RGB(255, 255, 255), 0.55)
        EntityTexture e, tex
        e = Box(side * 3.17, -0.39, 0, 0.08, 0.74, 6.4, RGB(255, 255, 255), 0.55)
        EntityTexture e, tex
        e = Box(0, -0.04, side * 3.13, 6.4, 0.09, 0.15, walnut, 0.4)
        e = Box(side * 3.13, -0.04, 0, 0.15, 0.09, 6.4, walnut, 0.4)
        e = Box(0, -0.065, side * 3.05, 6.2, 0.012, 0.012, brass, 0.4)
        e = Box(side * 3.05, -0.065, 0, 0.012, 0.012, 6.2, brass, 0.4)
    Next
End Sub

Public Sub BuildRoom()
    Dim e As Integer
    BuildTable
    e = CreatePlane()
    ScaleEntity e, 6.5, 1, 6.5
    PositionEntity e, 0, -0.76, 0
    EntityColor e, RGB(54, 40, 32)
    EntityPBR e, 0, 0.5
    EntityShadow e, False, True
    e = Box(0, 1.07, 3.25, 6.6, 3.66, 0.1, plaster, 0.8)
    e = Box(-3.25, 1.07, 0, 0.1, 3.66, 6.6, plaster, 0.8)
    e = Box(3.25, 1.07, 0, 0.1, 3.66, 6.6, plaster, 0.8)
    Panelling
    BuildShelf
End Sub
