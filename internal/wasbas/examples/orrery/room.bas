' room.bas - the study around the orrery: a round mahogany table under the lamp, a dark floor,
' panelled walls, a moonlit window in the north wall and a bookshelf on the west wall. The books'
' sizes and colours come from the demo's own LCG, so every run builds the same room.

Import paint

Public Dim rng As Integer = 1874
Dim bookMaster(5) As Integer
Dim leather() As Integer = {RGB(112, 30, 28), RGB(36, 72, 46), RGB(34, 42, 80), RGB(150, 104, 60), RGB(30, 28, 26), RGB(168, 132, 52)}
Dim walnut As Integer = RGB(70, 46, 32)
Dim darkWood As Integer = RGB(26, 20, 16)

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
Function Box(x As Double, y As Double, z As Double, sx As Double, sy As Double, sz As Double, c As Integer, rough As Double) As Integer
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

' PaintWindow paints the night in the window pane (128 x 192, top row first): a navy gradient, a few
' stars and a pale moon in the upper left pane. The pane's emissive intensity sets the brightness.
Function PaintWindow() As Integer
    Dim img As Integer = CreateImage(128, 192)
    Dim x, y, k, v, d, dx, dy, tone As Integer
    For y = 0 To 191
        For x = 0 To 127
            SetPixel img, x, y, RGB(6 + 16 * y \ 191, 10 + 24 * y \ 191, 30 + 40 * y \ 191)
        Next
    Next
    For k = 1 To 40
        x = Rand(128)
        y = Rand(192)
        v = 200 + Rand(56)
        SetPixel img, x, y, RGB(v, v, v)
    Next
    For dy = -11 To 11
        For dx = -11 To 11
            d = dx * dx + dy * dy
            If d <= 121 Then
                tone = 244 - (dx + dy) \ 3
                SetPixel img, 32 + dx, 36 + dy, RGB(tone, tone - 6, tone - 24)
            End If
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
                    e = Box(0, 0, 0, 1, 1, 1, leather(b), 0.75)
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

' BuildRoom builds the table, the floor, four walls 6.5 m apart up to 2.9 m, the window with its
' frame and cross (a pane lit by the night outside, luminance 0.17), and the shelf.
Public Sub BuildRoom()
    Dim e As Integer
    Dim wall As Integer = RGB(110, 84, 62)
    BuildTable
    e = CreatePlane()
    ScaleEntity e, 6.5, 1, 6.5
    PositionEntity e, 0, -0.76, 0
    EntityColor e, RGB(54, 40, 32)
    EntityPBR e, 0, 0.5
    EntityShadow e, False, True
    e = Box(0, 1.07, -3.25, 6.6, 3.66, 0.1, wall, 0.8)
    e = Box(0, 1.07, 3.25, 6.6, 3.66, 0.1, wall, 0.8)
    e = Box(-3.25, 1.07, 0, 0.1, 3.66, 6.6, wall, 0.8)
    e = Box(3.25, 1.07, 0, 0.1, 3.66, 6.6, wall, 0.8)
    e = Box(0.9, 1.0, -3.19, 1.4, 2.0, 0.02, RGB(20, 28, 44), 0.2)
    EntityTexture e, PaintWindow(), "emissive"
    EntityEmissive e, RGB(255, 255, 255), 1.2
    e = Box(0.9, 2.02, -3.17, 1.56, 0.08, 0.04, darkWood, 0.5)
    e = Box(0.9, -0.02, -3.17, 1.56, 0.08, 0.04, darkWood, 0.5)
    e = Box(0.16, 1.0, -3.17, 0.08, 2.12, 0.04, darkWood, 0.5)
    e = Box(1.64, 1.0, -3.17, 0.08, 2.12, 0.04, darkWood, 0.5)
    e = Box(0.9, 1.0, -3.165, 0.04, 2.0, 0.03, darkWood, 0.5)
    e = Box(0.9, 1.3, -3.165, 1.4, 0.04, 0.03, darkWood, 0.5)
    BuildShelf
End Sub
