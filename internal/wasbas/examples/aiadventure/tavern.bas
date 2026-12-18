' tavern.bas - the picture of the tavern: a timber room lit by a big fire, a hanging lantern and moonlight at the
' window; the innkeeper behind the bar, an old woman by the fire, a wizard, a merchant, a guard, a child and a baker
' as silhouettes with a warm rim of firelight. Everything flickers with the frame counter; no Rnd is used.
Import World
Import Art
Import Words
Const BX0 = 140
Const BY0 = 62
Const BX1 = 500
Const BY1 = 206
Dim bg As Integer

Sub TavWindow(ft As Integer)
    Rect 168, 82, 52, 52, &H20160C
    Rect 172, 86, 44, 44, &H2A4468
    Rect 172, 86, 44, 22, &H4A6E98
    Rect 192, 86, 3, 44, &H20160C
    Rect 172, 107, 44, 3, &H20160C
    Circle 205, 97, 4, &HE8EEF8
    SetBlend 1
    SetAlpha 0.12
    Quad 172, 130, 216, 130, 250, 206, 150, 206, &H6890D8
    SetBlend 0
    SetAlpha 1
End Sub

Sub TavShelves(ft As Integer)
    Dim i As Integer, k As Integer, y As Integer
    For k = 0 To 1
        y = 112 + k * 24
        Rect 232, y, 166, 4, &H2A1A0C
        For i = 0 To 13
            Rect 238 + i * 11.5, y - 12 + (i And 1) * 3, 6, 12 - (i And 1) * 3, RGB(70 + Hsh(i, k, 7) \ 3, 50 + Hsh(i, k, 8) \ 5, 30 + Hsh(i, k, 9) \ 3)
            SetAlpha 0.5
            Rect 239 + i * 11.5, y - 11 + (i And 1) * 3, 1, 9, &HFFE8B0
            SetAlpha 1
        Next
    Next
    If thLoc(11) = 2 Then
        Rect 372, 124, 14, 12, &H7A2418
        Rect 372, 124, 3, 12, &H4A1410
        Rect 375, 126, 10, 1, &HD8C080
    End If
End Sub

Sub TavBar(ft As Integer)
    Dim i As Integer
    Person 310, 176, 0.86, 0, &HFF9A48, 1
    Rect 296, 150, 28, 22, &HC8B090
    Quad 188, 168, 432, 168, 440, 176, 180, 176, &H8A5A2C
    Rect 180, 176, 260, 34, &H3A2210
    For i = 0 To 6
        Rect 190 + i * 36, 181, 30, 24, &H2A180A
        Rect 190 + i * 36, 181, 30, 24, &H5A3A1A, False
    Next
    Rect 180, 176, 260, 2, &HC89A58
    Rect 216, 158, 9, 11, &H8A8E96
    Rect 380, 158, 9, 11, &H8A8E96
    Ellipse 220, 158, 5, 2, &HE8C060
End Sub

Sub TavFire(ft As Integer)
    Dim i As Integer
    Rect 424, 96, 96, 110, &H5A5248
    Rect 436, 112, 72, 94, &H0C0806
    Ellipse 472, 112, 36, 14, &H0C0806
    Rect 418, 90, 108, 8, &H3A342C
    For i = 0 To 8
        Rect 424 + (i And 1) * 6, 100 + i * 12, 40 + Hsh(i, 1, 5) \ 8, 1, &H2A2620
    Next
    Rect 444, 196, 56, 10, &H3A2210
    Ellipse 472, 198, 24, 6, &H6A3A16
    Flame 458, 198, 62, ft, 3
    Flame 484, 198, 74, ft, 4
    Flame 472, 198, 52, ft, 5
End Sub

Sub TavBarrel(x As Double, y As Double, s As Double)
    Ellipse x, y, 25 * s, 30 * s, &H4A2C14
    Ellipse x, y, 25 * s, 30 * s, &H1C1008, False
    Rect x - 24 * s, y - 14 * s, 48 * s, 3 * s, &H2A2628
    Rect x - 24 * s, y + 10 * s, 48 * s, 3 * s, &H2A2628
    Ellipse x, y - 28 * s, 18 * s, 6 * s, &H6A4422
End Sub

Sub TavTable(x As Double, y As Double, w As Double)
    Quad x, y, x + w, y, x + w - 12, y - 16, x + 12, y - 16, &H6A4624
    Rect x, y, w, 5, &H3A2410
    Rect x + 6, y + 5, 6, 28, &H3A2410
    Rect x + w - 12, y + 5, 6, 28, &H3A2410
    Rect x + w * 0.3, y - 14, 7, 8, &H9A9EA6
    Rect x + w * 0.7, y - 14, 7, 8, &H9A9EA6
End Sub

Sub TavLantern(ft As Integer)
    Dim sw As Double = Sin(ft * 0.045) * 7
    Line 300, 0, 300 + sw, 34, &H1A1008
    Rect 292 + sw, 34, 16, 4, &H2A2018
    Rect 294 + sw, 38, 12, 14, &H3A2A18
    Rect 296 + sw, 40, 8, 10, &HFFC060
    Flame 300 + sw, 50, 14, ft, 7
    Glow 300 + sw, 46, 130, &HFFA040, 0.5 * Flicker(ft, 7)
End Sub

' DrawTavern paints the whole picture of the tavern for the frame ft.
Public Sub DrawTavern(ft As Integer)
    Dim i As Integer, f As Double = Flicker(ft, 3)
    If bg = 0 Then
        bg = CreateImage(160, 72)
        Dim c() As Integer = {30, 20, 14, 84, 56, 32, 104, 68, 40, 84, 56, 32, 92, 62, 38}
        BakeRoom bg, BX0, BY0, BX1, BY1, c
    End If
    DrawImage bg, 0, 0, 640, 288
    Joints BX0, BY0, BX1, BY1, True
    SetAlpha 0.28
    For i = 0 To 14
        Rect 142 + i * 24, 66, 2, 84, &H1A0E06
    Next
    Rect 140, 148, 360, 4, &H1A0E06
    SetAlpha 1
    For i = 0 To 2
        Rect 0, 12 + i * 22, 640, 5 + i, &H1E1209
        SetAlpha 0.3
        Rect 0, 17 + i * 22 + i, 640, 6, &H000000
        SetAlpha 1
    Next
    TavWindow ft
    TavShelves ft
    TavBar ft
    TavFire ft
    TavBarrel 70, 258, 1.2
    TavBarrel 128, 268, 1
    TavBarrel 84, 214, 0.9
    Person 168, 240, 0.95, 1, &HFFA050, 1
    Person 46, 222, 0.9, 3, &HFF9A48, 1
    Rect 548, 168, 10, 44, &H2A1A0C
    Rect 536, 196, 24, 5, &H2A1A0C
    Person 541, 202, 0.85, 5, &HFFB060, -1
    Person 420, 282, 0.5, 0, &HFFA858, 1
    Person 270, 252, 0.9, 4, &HFFA050, 1
    TavTable 230, 266, 120
    Person 488, 262, 0.9, 2, &HFFA858, -1
    TavTable 440, 276, 110
    TavLantern ft
    Glow 470, 170, 230, &HFF7A20, 0.62 * f
    Glow 470, 196, 70, &HFFC060, 0.5 * f
    Glow 194, 108, 90, &H4A78E0, 0.28
    SetBlend 1
    SetAlpha 0.16 * f
    Ellipse 430, 252, 150, 26, &HFF8A30
    SetBlend 0
    SetAlpha 1
End Sub
