' hall.bas - the picture of the hall: a stone room in perspective with two torches, a lighthouse painting, an
' arched door (north), a statue in an alcove, a well, a chest, stairs and a table. Things you take vanish from the
' picture (they are read from thLoc), and the torch flames and glows flicker with the frame counter.
Import World
Import Art
Import Words
Const I_LANTERN = 1
Const I_KEY = 2
Const I_ROPE = 3
Const I_SWORD = 4
Const I_COIN = 5
Const I_MUSHROOM = 6
Const I_TORCH = 7
Const I_MAP = 8
Const I_RING = 10
Const BX0 = 190
Const BY0 = 70
Const BX1 = 450
Const BY1 = 200
Dim bg As Integer

Sub HallPainting(ft As Integer)
    Dim i As Integer
    Rect 205, 92, 62, 64, &H2A1A08
    Rect 207, 94, 58, 60, &HC8A04A
    Rect 210, 97, 52, 54, &H1C2438
    For i = 0 To 10
        Rect 210, 97 + i * 3, 52, 3, RGB(28 + i * 5, 36 + i * 4, 60 + i * 5)
    Next
    Rect 210, 134, 52, 17, &H14283C
    For i = 0 To 3
        Line 212, 138 + i * 4, 260, 137 + i * 4 + (i And 1), &H3C5C78
    Next
    Quad 232, 135, 240, 135, 238, 112, 234, 112, &HE8E0D0
    Rect 234, 120, 4, 4, &HC03020
    Rect 234, 127, 4, 3, &HC03020
    Rect 233, 108, 6, 4, &H505860
    SetBlend 1
    SetAlpha 0.2 + 0.1 * Sin(ft * 0.1)
    Triangle 236, 110, 262, 100, 262, 116, &HFFE890
    SetBlend 0
    SetAlpha 1
    Rect 205, 92, 62, 64, &H000000, False
End Sub

Sub HallDoor(ft As Integer)
    Dim i As Integer
    Quad 278, 200, 278, 128, 286, 110, 362, 110, &H0C0806
    Rect 282, 122, 76, 78, &H2E1C0E
    Ellipse 320, 122, 38, 18, &H2E1C0E
    For i = 0 To 6
        Rect 284 + i * 10.4, 112, 1, 88, &H1A0F08
        If i < 6 Then Rect 285 + i * 10.4, 112, 8, 88, RGB(54 + Hsh(i, 1, 8) \ 12, 34 + Hsh(i, 2, 8) \ 20, 16)
    Next
    Rect 282, 138, 76, 5, &H141010
    Rect 282, 176, 76, 5, &H141010
    Circle 345, 158, 3.4, &HB08A3A, False
    Circle 345, 158, 1.4, &HD8B050
    For i = 0 To 3
        Rect 280 + i * 2, 110 - i * 2, 80 - i * 4, 2, &H4A4038
    Next
    Rect 276, 108, 88, 3, &H5A5046
    SetBlend 1
    SetAlpha 0.16 * Flicker(ft, 5)
    Rect 282, 190, 76, 10, &HFF9A38
    SetBlend 0
    SetAlpha 1
End Sub

Sub HallStatue(ft As Integer)
    Rect 388, 96, 50, 104, &H08060A
    Ellipse 413, 96, 25, 12, &H08060A
    Rect 398, 176, 30, 24, &H4C4A48
    Rect 398, 176, 30, 3, &H7A7874
    Ellipse 413, 150, 10, 25, &H5E5C5A
    Rect 403, 140, 20, 36, &H5E5C5A
    Circle 413, 118, 8, &H6A6866
    Line 421, 128, 428, 108, &H5E5C5A
    Rect 400, 142, 5, 32, &H787672
    Circle 411, 117, 1.6, &H2A2018
    SetBlend 1
    SetAlpha 0.4 + 0.4 * Sin(ft * 0.06)
    Circle 411, 117, 2.2, &H3CC8A0
    Circle 416, 117, 2.2, &H3CC8A0
    SetBlend 0
    SetAlpha 1
End Sub

Sub HallStairs()
    Dim i As Integer
    For i = 0 To 6
        SetAlpha 1 - i * 0.11
        Quad 6 + i * 11, 270 - i * 17, 100 + i * 5, 270 - i * 17, 100 + i * 5, 282 - i * 17, 6 + i * 11, 282 - i * 17, RGB(70 - i * 7, 62 - i * 6, 56 - i * 5)
        Rect 6 + i * 11, 270 - i * 17, 94 - i * 6, 2, RGB(120 - i * 12, 110 - i * 12, 100 - i * 10)
    Next
    SetAlpha 1
    Triangle 74, 166, 96, 156, 100, 172, &H1E1A18
    Triangle 60, 170, 70, 160, 80, 172, &H2A2622
End Sub

Sub HallWell(ft As Integer)
    Dim i As Integer
    Ellipse 320, 274, 64, 18, &H15110E
    Rect 258, 252, 124, 22, &H5A5650
    For i = 0 To 7
        Rect 258 + i * 16, 252, 1, 22, &H2A2622
        Rect 258, 254 + (i And 3) * 5, 124, 1, &H3A3632
    Next
    Rect 258, 252, 124, 22, &H000000, False
    Ellipse 320, 253, 62, 17, &H8A867E
    Ellipse 320, 254, 54, 13, &H1E1A18
    Ellipse 320, 256, 49, 10, &H0A141E
    SetBlend 1
    SetAlpha 0.25 + 0.2 * Sin(ft * 0.15)
    Line 300 + Sin(ft * 0.1) * 6, 257, 320 + Sin(ft * 0.1) * 6, 255, &H5AA0C8
    Line 330 - Sin(ft * 0.12) * 6, 259, 346 - Sin(ft * 0.12) * 6, 258, &H5AA0C8
    SetBlend 0
    SetAlpha 1
End Sub

Sub HallChest(ft As Integer)
    Dim lidUp As Boolean = thLoc(I_RING) <> 0
    Quad 128, 262, 208, 262, 206, 232, 130, 232, &H3A200E
    Quad 128, 262, 208, 262, 208, 258, 128, 258, &H241408
    Rect 128, 246, 80, 3, &H1A1614
    Rect 150, 232, 5, 30, &H1A1614
    Rect 181, 232, 5, 30, &H1A1614
    Rect 164, 244, 12, 10, &HB08A3A
    If lidUp Then
        Quad 130, 232, 206, 232, 202, 212, 134, 212, &H2E1A0A
        Quad 130, 232, 206, 232, 206, 226, 130, 226, &H120A04
        If thLoc(I_RING) = 1 Then
            Glow 168, 230, 30, &HFFF0A0, 0.5
            Circle 168, 228, 4, &HC0C8D0, False
            Circle 171, 225, 1.8, &H40E080
        End If
    Else
        Quad 130, 232, 206, 232, 202, 218, 134, 218, &H4A2A12
        Rect 150, 218, 5, 14, &H1A1614
        Rect 181, 218, 5, 14, &H1A1614
    End If
End Sub

Sub HallTable(ft As Integer)
    Quad 470, 244, 600, 244, 590, 224, 480, 224, &H5A3A1C
    Rect 470, 244, 130, 5, &H2E1C0C
    Rect 474, 249, 6, 32, &H2E1C0C
    Rect 590, 249, 6, 32, &H2E1C0C
    If thLoc(I_MAP) = 1 Then
        Quad 496, 238, 540, 238, 536, 228, 500, 228, &HD8C48A
        Circle 520, 233, 2.4, &HC03020, False
        Line 504, 234, 514, 231, &H6A4A20
    End If
    If thLoc(I_KEY) = 1 Then
        Circle 562, 232, 3, &HB08A3A, False
        Line 565, 232, 576, 232, &HB08A3A
        Rect 574, 232, 2, 4, &HB08A3A
    End If
    If thLoc(I_SWORD) = 1 Then
        Quad 462, 262, 466, 262, 478, 190, 474, 190, &HA8B0B8
        Rect 458, 250, 14, 3, &H8A6A2A
        Rect 462, 254, 5, 10, &H3A2412
    End If
End Sub

Sub HallFloor(ft As Integer)
    If thLoc(I_LANTERN) = 1 Then
        Rect 395, 258, 20, 20, &H6A3A18
        Rect 395, 258, 20, 3, &H8A5A28
        Rect 397, 262, 16, 13, &H1C2830
        Line 398, 264, 412, 273, &H5A7080
        Circle 405, 254, 6, &H6A3A18, False
    End If
    If thLoc(I_ROPE) = 1 Then
        Ellipse 232, 276, 18, 7, &H4A3418
        Ellipse 232, 275, 12, 4, &H2A1C0C
        Ellipse 232, 274, 15, 5, &H7A5A30, False
    End If
    If thLoc(I_COIN) = 1 Then
        Ellipse 438, 268, 6, 3, &HE8B840
        SetBlend 1
        SetAlpha 0.3 + 0.3 * Sin(ft * 0.2)
        Circle 438, 267, 9, &HFFD060
        SetBlend 0
        SetAlpha 1
    End If
    If thLoc(I_MUSHROOM) = 1 Then
        Rect 118, 268, 3, 8, &HC8D0C0
        Ellipse 119, 267, 8, 5, &H6A7AA8
        Glow 119, 268, 26, &H4890FF, 0.4 + 0.2 * Sin(ft * 0.08)
    End If
End Sub

Sub HallTorch(x As Integer, mine As Boolean, ft As Integer, k As Integer)
    Rect x - 2, 132, 4, 26, &H2A1C0E
    Rect x - 7, 148, 14, 4, &H1C1410
    If mine Then Rect x - 4, 126, 8, 8, &H4A2A10
    If mine Then Flame x, 128, 30, ft, k
    If mine Then Glow x, 120, 120, &HFF8A28, 0.55 * Flicker(ft, k)
End Sub

' DrawHall paints the whole picture of the hall for the frame ft.
Public Sub DrawHall(ft As Integer)
    If bg = 0 Then
        bg = CreateImage(160, 72)
        Dim c() As Integer = {30, 28, 36, 52, 46, 42, 60, 54, 48, 52, 46, 42, 44, 38, 34}
        BakeRoom bg, BX0, BY0, BX1, BY1, c
    End If
    DrawImage bg, 0, 0, 640, 288
    Joints BX0, BY0, BX1, BY1, False
    HallStairs
    HallPainting ft
    HallDoor ft
    HallStatue ft
    HallWell ft
    HallChest ft
    HallTable ft
    HallFloor ft
    HallTorch 78, thLoc(I_TORCH) = 1, ft, 1
    HallTorch 562, True, ft, 2
    If thLoc(I_TORCH) <> 1 Then
        SetAlpha 0.3
        Rect 0, 0, 220, 288, &H000000
        SetAlpha 1
    End If
    Glow 320, 198, 90, &HFF9A38, 0.2 * Flicker(ft, 5)
End Sub
