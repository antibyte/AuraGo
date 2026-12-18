' art.bas - the painter's tools shared by the two scenes: soft light, flames, silhouettes, a baked room backdrop,
' dust and a vignette. Light is drawn with additive circles; the room itself is baked once into a small image
' (160 x 72 pixels, stretched over the 640 x 288 picture, which is what makes the shading soft). No Rnd: the
' flicker comes from the frame counter and the small hash of words.bas.
Import Words
Dim q(3) As Vec2
Dim fp(6) As Vec2
Dim bk(71, 159) As Integer

' Quad fills a four-sided polygon.
Public Sub Quad(x1 As Double, y1 As Double, x2 As Double, y2 As Double, x3 As Double, y3 As Double, x4 As Double, y4 As Double, col As Integer)
    q(0) = Vec2(x1, y1): q(1) = Vec2(x2, y2): q(2) = Vec2(x3, y3): q(3) = Vec2(x4, y4)
    FillPolygon q, col
End Sub

' Glow adds a soft pool of light: 24 nested circles that add up to a bright centre.
Public Sub Glow(x As Double, y As Double, r As Double, col As Integer, a As Double)
    Dim i As Integer
    SetBlend 1
    For i = 0 To 23
        SetAlpha a / 15
        Circle x, y, r * (1 - i / 24), col
    Next
    SetBlend 0
    SetAlpha 1
End Sub

' Flicker is a lively brightness around 1 for the light number k.
Public Function Flicker(ft As Integer, k As Integer) As Double
    Return 0.78 + 0.14 * Sin(ft * 0.31 + k * 2.1) + 0.06 * Sin(ft * 0.93 + k) + Hsh(ft \ 2, k, 3) / 255 * 0.12
End Function

' Tongue fills one flame tongue: a teardrop from the base width w to a tip h above that leans by sway.
Sub Tongue(x As Double, y As Double, w As Double, h As Double, sway As Double, col As Integer)
    fp(0) = Vec2(x - w, y): fp(1) = Vec2(x - w * 0.95, y - h * 0.38): fp(2) = Vec2(x + sway * 0.5 - w * 0.45, y - h * 0.7)
    fp(3) = Vec2(x + sway, y - h)
    fp(4) = Vec2(x + sway * 0.5 + w * 0.45, y - h * 0.7): fp(5) = Vec2(x + w * 0.95, y - h * 0.38): fp(6) = Vec2(x + w, y)
    FillPolygon fp, col
End Sub

' Flame draws a layered flame with its base at x, y and height h, swaying with the frame counter. A tall flame
' gets two smaller tongues beside the main one, and a few sparks rise from it.
Public Sub Flame(x As Double, y As Double, h As Double, ft As Integer, k As Integer)
    Dim f As Double = Flicker(ft, k), sway As Double = Sin(ft * 0.22 + k * 1.7) * h * 0.14, hh As Double = h * f, w As Double = h * 0.15
    Dim i As Integer, s2 As Double = Sin(ft * 0.31 + k) * h * 0.1
    If h > 40 Then
        Tongue x - w * 1.2, y, w * 0.8, hh * 0.62, -s2, &HC8300C
        Tongue x + w * 1.3, y, w * 0.8, hh * 0.7, s2, &HC8300C
    End If
    Tongue x, y, w, hh, sway, &HC8300C
    Tongue x, y, w * 0.78, hh * 0.86, sway * 0.9, &HFF7A18
    Tongue x, y, w * 0.5, hh * 0.62, sway * 0.7, &HFFC83C
    Tongue x, y, w * 0.26, hh * 0.34, sway * 0.4, &HFFF6C8
    SetBlend 1
    For i = 0 To 2
        SetAlpha 0.7
        Circle x + sway + Sin(ft * 0.13 + i * 2 + k) * h * 0.2, y - hh * (0.7 + ((ft * 2 + i * 23 + k * 7) Mod 60) / 60), 1.1, &HFFB040
    Next
    SetBlend 0
    SetAlpha 1
End Sub

' Person draws a silhouette standing at x, y (feet) with scale s; kind picks the hat or tool; rim is the colour
' of the light that touches its edge from the side lx (-1 left, 1 right).
Public Sub Person(x As Double, y As Double, s As Double, kind As Integer, rim As Integer, lx As Integer)
    Dim body As Integer = &H0E0C16, i As Integer, ox As Double, oy As Double, c As Integer
    For i = 0 To 1
        ox = 0: oy = 0: c = body
        If i = 0 Then ox = lx * 1.6: oy = -1: c = rim
        Ellipse x + ox, y - 24 * s + oy, 13 * s, 24 * s, c
        Circle x + ox, y - 55 * s + oy, 8 * s, c
        Select Case kind
            Case 1
                Triangle x - 11 * s + ox, y - 59 * s + oy, x + 11 * s + ox, y - 59 * s + oy, x + ox + 3 * s, y - 92 * s + oy, c
            Case 2
                Rect x - 7 * s + ox, y - 74 * s + oy, 14 * s, 16 * s, c
            Case 3
                Line x + 17 * s + ox, y - 100 * s + oy, x + 17 * s + ox, y + oy, c
            Case 4
                Ellipse x - 12 * s + ox, y - 36 * s + oy, 12 * s, 14 * s, c
            Case 5
                Circle x - 5 * s * lx + ox, y - 63 * s + oy, 4.5 * s, c
                Triangle x - 17 * s + ox, y - 46 * s + oy, x + 17 * s + ox, y - 46 * s + oy, x + ox, y - 8 * s + oy, c
        End Select
    Next
End Sub

' Vignette darkens the corners and edges of the picture with stacked translucent bands.
Public Sub Vignette()
    Dim i As Integer
    For i = 0 To 11
        SetAlpha 0.065
        Rect 0, 0, 640, (12 - i) * 5, &H000000
        Rect 0, 288 - (12 - i) * 5, 640, (12 - i) * 5, &H000000
        Rect 0, 0, (12 - i) * 9, 288, &H000000
        Rect 640 - (12 - i) * 9, 0, (12 - i) * 9, 288, &H000000
    Next
    SetAlpha 1
End Sub

' Motes are specks of dust drifting through the light.
Public Sub Motes(ft As Integer)
    Dim i As Integer, x As Double, y As Double
    SetBlend 1
    For i = 0 To 17
        x = CInt(Hsh(i, 1, 4) * 2.5 + ft * (0.15 + Hsh(i, 2, 4) / 900) + Sin(ft * 0.02 + i) * 14) Mod 640
        y = 288 - CInt(Hsh(i, 3, 4) * 1.1 + ft * (0.2 + Hsh(i, 4, 4) / 700)) Mod 260
        SetAlpha 0.2 + 0.25 * Sin(ft * 0.07 + i * 1.3) ^ 2
        Circle x, y, 1 + (i And 1) * 0.6, &HFFD9A0
    Next
    SetBlend 0
    SetAlpha 1
End Sub

Function Mx(v As Double) As Integer
    If v < 0 Then Return 0
    If v > 255 Then Return 255
    Return CInt(v)
End Function

' BakeRoom paints a perspective room (ceiling, left wall, back wall, right wall, floor) into the image img.
' The back wall spans bx0 to bx1 and by0 to by1; the five colours are given as red, green and blue triples.
Public Sub BakeRoom(img As Integer, bx0 As Integer, by0 As Integer, bx1 As Integer, by1 As Integer, cols() As Integer)
    Dim i As Integer, j As Integer, x As Integer, y As Integer, top As Double, bot As Double, reg As Integer
    Dim sh As Double, n As Double, d As Double
    For j = 0 To 71
        y = j * 4 + 2
        For i = 0 To 159
            x = i * 4 + 2
            If x < bx0 Then
                top = by0 * x / bx0: bot = 288 - (288 - by1) * x / bx0
            ElseIf x > bx1 Then
                top = by0 * (640 - x) / (640 - bx1): bot = 288 - (288 - by1) * (640 - x) / (640 - bx1)
            Else
                top = by0: bot = by1
            End If
            If y < top Then
                reg = 0: sh = 0.55 + 0.35 * y / Max(top, 1)
            ElseIf y > bot Then
                reg = 4: sh = 0.5 + 0.5 * (y - bot) / Max(288 - bot, 1)
            ElseIf x < bx0 Then
                reg = 1: sh = 0.5 + 0.5 * x / bx0
            ElseIf x > bx1 Then
                reg = 3: sh = 0.5 + 0.5 * (640 - x) / (640 - bx1)
            Else
                reg = 2: sh = 0.8
            End If
            n = 0.9 + Hsh(i, j, 1) / 255 * 0.2 + Hsh(i \ 3, j \ 3, 2) / 255 * 0.08
            d = Sqr((x - 320) ^ 2 + (y - 150) ^ 2) / 420
            sh = sh * n * (1.12 - d * 0.5)
            bk(j, i) = RGB(Mx(cols(reg * 3) * sh), Mx(cols(reg * 3 + 1) * sh), Mx(cols(reg * 3 + 2) * sh))
        Next
    Next
    SetImagePixels img, bk
End Sub

' Joints draws the stone joints of a room: block rows on the back wall, joints that run into the distance on the
' side walls and flagstones on the floor, all as faint dark and light lines.
Public Sub Joints(bx0 As Integer, by0 As Integer, bx1 As Integer, by1 As Integer, wood As Boolean)
    Dim k As Integer, y As Double, x As Double, t As Double, vy As Double = (by0 + by1) / 2, sc As Double = 320 / (320 - bx0)
    For k = 0 To 6
        If wood Then Exit For
        For x = bx0 + (k And 1) * 22 To bx1 - 20 Step 44
            If Hsh(CInt(x), k, 12) > 90 Then
                SetAlpha 0.06 + Hsh(CInt(x), k, 13) / 255 * 0.1
                If Hsh(CInt(x), k, 14) > 128 Then Rect x, by0 + (by1 - by0) * k / 7, 44, (by1 - by0) / 7, &HFFFFFF Else Rect x, by0 + (by1 - by0) * k / 7, 44, (by1 - by0) / 7, &H000000
            End If
        Next
    Next
    SetAlpha 0.42
    LineWidth 1
    For k = 1 To 6
        y = by0 + (by1 - by0) * k / 7
        If Not wood Then Line bx0, y, bx1, y, &H050408
        Line 0, vy + (y - vy) * sc, bx0, y, &H050408
        Line 640, vy + (y - vy) * sc, bx1, y, &H050408
        For x = bx0 + 18 + (k And 1) * 22 To bx1 - 10 Step 44
            If Not wood Then Line x + Hsh(CInt(x), k, 6) / 40, y, x + Hsh(CInt(x), k, 6) / 40, y + (by1 - by0) / 7, &H050408
        Next
    Next
    For k = 1 To 5
        t = (k / 6) ^ 1.5
        x = bx0 * (1 - t)
        Line x, by0 * (1 - t), x, 288 - (288 - by1) * (1 - t), &H050408
        x = 640 - x
        Line x, by0 * (1 - t), x, 288 - (288 - by1) * (1 - t), &H050408
    Next
    For k = -6 To 6
        Line 320 + k * (bx1 - bx0) / 12, by1, 320 + k * 53, 288, &H050408
    Next
    For k = 1 To 5
        y = by1 + (288 - by1) * (k / 6) ^ 1.7
        Line (288 - y) / (288 - by1) * bx0, y, 640 - (288 - y) / (288 - by1) * bx0, y, &H050408
    Next
    SetAlpha 0.07
    For k = 1 To 6
        If Not wood Then Line bx0, by0 + (by1 - by0) * k / 7 + 1, bx1, by0 + (by1 - by0) * k / 7 + 1, &HFFFFFF
    Next
    SetAlpha 1
End Sub
