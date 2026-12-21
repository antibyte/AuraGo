' sea.bas - the toy-theatre sea: four rows of cardboard wave boards with scalloped tops, each row in two halves (the
' even and the odd scallops) that heave, slide and tilt on their own, so crests of neighbouring rows and halves cross;
' the teapot island on the horizon behind the last row, the lightning bolt painted with light, and the rain.
Import util
Import lights

Public Const NROW = 4
Public Const ISLX = 0.2
Public Dim island, bolt(7), rain As Integer
Dim rowA(NROW - 1), rowB(NROW - 1), body(NROW - 1) As Integer
Dim foamE(63) As Integer
Dim nFoam As Integer
Dim rowBase(NROW - 1), rowZ(NROW - 1), rowSp(NROW - 1) As Double
Dim rainDebt, lastSea As Double
Dim boltOn As Boolean

' BuildRow makes one row of wave boards: a body board on the pivot of the even scallops, and scallop discs of
' diameter d (a foam disc behind a sea disc) spaced sp apart, the odd ones on their own pivot.
Sub BuildRow(r As Integer, z As Double, y As Double, d As Double, sp As Double, c As Integer, foam As Integer)
    Dim i, e, p As Integer
    rowZ(r) = z
    rowBase(r) = y
    rowSp(r) = sp
    rowA(r) = Pivot(0, 0, y, z)
    rowB(r) = Pivot(0, 0, y, z + 0.012)
    body(r) = Mk(KCUBE, rowA(r), 0, -0.8, 0, 12, 1.6, 0.1, c, 0.15, 0.4)
    Glow body(r), c, 0.16
    EntityShadow body(r), False, True
    For i = 0 To CInt(Int(11.0 / sp))
        If i Mod 2 = 0 Then p = rowA(r) Else p = rowB(r)
        e = Mk(KCYL, p, -5.5 + i * sp, 0, -0.03, d + 0.08, 0.1, d + 0.08, foam, 0.1, 0.5)
        RotateEntity e, 90, 0, 0
        EntityShadow e, False, False
        If nFoam < 64 Then
            foamE(nFoam) = e
            nFoam += 1
        End If
        e = Mk(KCYL, p, -5.5 + i * sp, -0.01, 0.0, d, 0.1, d, c, 0.2, 0.35)
        RotateEntity e, 90, 0, 0
        Glow e, c, 0.16
        EntityShadow e, False, True
    Next
End Sub

' BuildSea builds the four rows, the island, the lightning segments and the rain emitter.
Public Sub BuildSea()
    Dim i As Integer
    BuildRow 0, -3.3, 0.52, 1.0, 0.84, RGB(22, 58, 124), RGB(170, 196, 226)
    BuildRow 1, -2.7, 0.32, 1.1, 0.97, RGB(30, 88, 156), RGB(200, 222, 240)
    BuildRow 2, -2.1, 0.14, 0.92, 0.73, RGB(42, 122, 186), RGB(228, 242, 250)
    BuildRow 3, -1.5, -0.06, 1.2, 1.1, RGB(52, 142, 200), RGB(236, 246, 252)
    BuildIsland
    For i = 0 To 7
        bolt(i) = Mk(KCUBE, 0, 0, 0, -4.4, 0.1, 0.8, 0.05, RGB(255, 255, 255), 0, 1)
        Glow bolt(i), RGB(200, 220, 255), 9
        EntityShadow bolt(i), False, False
        HideEntity bolt(i)
    Next
    rain = CreateEmitter(2500)
    EmitterRate rain, 0, 1.1
    EmitterMotion rain, 0.3, 4, 0.8, -15, 0
    EmitterLook rain, RGB(150, 175, 215), RGB(90, 110, 160), 0.03, 0.022
End Sub

' BuildIsland makes the teapot island on the horizon: a dark sand mound, a round glazed body with a banded belly, a lid
' with a brass knob, a curved spout to the left, a solid handle to the right and one small warm arched window. Muted
' glazes, so the light of the window only touches the shape. It is about 1.5 m tall and rises behind the back row.
Sub BuildIsland()
    Dim e As Integer
    Dim glaze As Integer = RGB(124, 164, 168)
    Dim glaze2 As Integer = RGB(150, 186, 184)
    Dim band As Integer = RGB(178, 120, 94)
    island = Pivot(0, ISLX, -1.4, -3.95)
    e = Mk(KSPHERE, island, 0, 0, 0, 2.3, 0.7, 1.4, RGB(98, 84, 64), 0, 0.95)
    e = Mk(KSPHERE, island, 0, 0.64, 0, 1.18, 1.0, 1.0, glaze, 0.1, 0.3)
    Glow e, glaze, 0.1
    e = Mk(KCYL, island, 0, 0.62, 0, 1.19, 0.07, 1.0, band, 0.1, 0.4)
    e = Mk(KCYL, island, 0, 0.36, 0, 1.0, 0.06, 0.84, band, 0.1, 0.4)
    e = Mk(KCYL, island, 0, 1.06, 0, 0.62, 0.07, 0.56, glaze2, 0.1, 0.3)
    e = Mk(KSPHERE, island, 0, 1.17, 0, 0.6, 0.24, 0.54, glaze2, 0.1, 0.3)
    e = Mk(KSPHERE, island, 0, 1.33, 0, 0.17, 0.17, 0.17, RGB(196, 154, 82), 1, 0.35)
    e = Mk(KCYL, island, -0.641, 0.527, 0, 0.3, 0.38, 0.3, glaze, 0.1, 0.3)
    RotateEntity e, 0, 0, 48
    e = Mk(KSPHERE, island, -0.782, 0.654, 0, 0.26, 0.26, 0.26, glaze, 0.1, 0.3)
    e = Mk(KCYL, island, -0.923, 0.729, 0, 0.23, 0.32, 0.23, glaze, 0.1, 0.3)
    RotateEntity e, 0, 0, 62
    e = Mk(KSPHERE, island, -1.065, 0.804, 0, 0.2, 0.2, 0.2, glaze, 0.1, 0.3)
    e = Mk(KCYL, island, -1.196, 0.837, 0, 0.18, 0.27, 0.18, glaze, 0.1, 0.3)
    RotateEntity e, 0, 0, 76
    e = Mk(KSPHERE, island, -1.327, 0.87, 0, 0.18, 0.18, 0.18, glaze2, 0.1, 0.3)
    e = Mk(KTORUS, island, 0.94, 0.7, 0, 0.74, 0.74, 0.5, glaze, 0.1, 0.3)
    e = Mk(KCUBE, island, 0.04, 0.5, 0.45, 0.2, 0.26, 0.08, RGB(255, 200, 110), 0, 0.5)
    Glow e, RGB(255, 190, 90), 1.5
    EntityShadow e, False, False
    e = Mk(KCYL, island, 0.04, 0.63, 0.45, 0.2, 0.08, 0.2, RGB(255, 200, 110), 0, 0.5)
    RotateEntity e, 90, 0, 0
    Glow e, RGB(255, 190, 90), 1.5
    EntityShadow e, False, False
    HideEntity island
End Sub

' UpdateSea moves the rows: t is the time, storm 0-1 makes them taller, faster and wider apart in their slide. Every
' row slides at its own speed in alternating directions, its odd half against its even half, and both heave out of
' step and tilt, so the crests cross.
Public Sub UpdateSea(t As Double, storm As Double)
    Dim i As Integer
    Dim a, f, sl, dir As Double
    For i = 0 To NROW - 1
        If i Mod 2 = 0 Then dir = 1 Else dir = -1
        a = 0.04 + 0.3 * storm
        f = 0.8 + 0.9 * storm + i * 0.17
        sl = Sin(t * (0.28 + 0.12 * i + 0.2 * storm) + i * 1.9) * (0.4 + 0.5 * storm) * dir
        PositionEntity rowA(i), sl, rowBase(i) + 0.5 * storm * (4 - i) * 0.55 + a * Sin(t * f + i * 2.3), rowZ(i)
        RotateEntity rowA(i), 0, 0, 3.5 * storm * Sin(t * f * 0.7 + i)
        PositionEntity rowB(i), -0.55 * sl + 0.3 * Sin(t * 0.45 + i * 2.1), rowBase(i) + 0.012 + 0.5 * storm * (4 - i) * 0.55 + a * 1.2 * Sin(t * f * 1.15 + i * 1.3 + 2), rowZ(i) + 0.012
        RotateEntity rowB(i), 0, 0, -4.5 * storm * Sin(t * f * 0.8 + i * 1.7)
    Next
End Sub

' SeaFlash lights the crests with the lightning: the foam and the boards glow blue-white while f (0-1) is high.
Public Sub SeaFlash(f As Double)
    Dim i As Integer
    If Abs(f - lastSea) < 0.04 AndAlso f > 0.01 Then Exit Sub
    If f < 0.01 AndAlso lastSea < 0.01 Then Exit Sub
    lastSea = f
    For i = 0 To nFoam - 1
        EntityEmissive foamE(i), RGB(190, 214, 255), 1.3 * f
    Next
End Sub

' IslandRise lifts the island out of the sea by p (0 hidden below, 1 risen), with a little overshoot. Its window only
' glows (emissive): a point light so close to the boards made a hot patch on the back row.
Public Sub IslandRise(p As Double, t As Double)
    Dim y As Double
    If p <= 0 Then
        HideEntity island
        Exit Sub
    End If
    ShowEntity island
    y = -1.35 + 2.35 * EaseBack(p) + 0.03 * Sin(t * 1.3)
    PositionEntity island, ISLX, y, -3.95
    RotateEntity island, 0, 0, 1.6 * Sin(t * 0.9)
End Sub

' Lightning shows a jagged bolt from the sky down to the sea at x when level > 0, brightest while level is high.
Public Sub Lightning(x As Double, level As Double)
    Dim i As Integer
    If level <= 0.01 AndAlso Not boltOn Then Exit Sub
    boltOn = level > 0.01
    Dim px As Double = x
    Dim py As Double = 6.2
    Dim nx As Double
    For i = 0 To 7
        If level <= 0.01 Then
            HideEntity bolt(i)
        Else
            ShowEntity bolt(i)
            nx = px + Sin(i * 2.7 + x * 3) * 0.55
            PositionEntity bolt(i), (px + nx) / 2, py - 0.38, -4.4
            RotateEntity bolt(i), 0, 0, Atn((nx - px) / 0.76) * 57.3
            ScaleEntity bolt(i), 0.06 + 0.03 * level, 0.84, 0.05
            Glow bolt(i), RGB(200, 220, 255), 10 * level
            px = nx
            py = py - 0.76
        End If
    Next
End Sub

' Rain lets drops fall in front of the backdrop while level > 0.
Public Sub UpdateRain(dt As Double, level As Double)
    rainDebt += dt * 300 * level
    Do While rainDebt >= 1
        rainDebt -= 1
        PositionEntity rain, -3.4 + Frac01() * 6.8, 4.6, -2.6 + Frac01() * 4
        EmitBurst rain, 1
    Loop
End Sub
