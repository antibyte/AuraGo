' chrome.bas - everything around the mirror: the gold frame with its bevels, filigree and jewels, the glass
' gloss and vignette over the picture, and the heads-up display. The picture lies at 40, 40 and is 560 x 420.
' The frame is drawn from filled and outlined polygons; light falls from the top left.
Import Scene
Dim q(3) As Vec2
Dim fl(7) As Vec2
Dim jewel() As Integer = {RGB(235, 60, 70), RGB(255, 150, 40), RGB(240, 215, 70), RGB(70, 210, 120), RGB(60, 170, 255), RGB(190, 90, 255)}
Const GOLD = &HFFE296
Const INK = &H120A06

Sub Quad(x1 As Double, y1 As Double, x2 As Double, y2 As Double, x3 As Double, y3 As Double, x4 As Double, y4 As Double, col As Integer)
    q(0) = Vec2(x1, y1): q(1) = Vec2(x2, y2): q(2) = Vec2(x3, y3): q(3) = Vec2(x4, y4)
    FillPolygon q, col
End Sub

' Ring draws a mitred frame band between a rectangle and the same rectangle d smaller, one colour per side.
Sub Ring(x0 As Integer, y0 As Integer, x1 As Integer, y1 As Integer, d As Integer, cT As Integer, cL As Integer, cB As Integer, cR As Integer)
    Quad x0, y0, x1, y0, x1 - d, y0 + d, x0 + d, y0 + d, cT
    Quad x0, y0, x0 + d, y0 + d, x0 + d, y1 - d, x0, y1, cL
    Quad x0, y1, x0 + d, y1 - d, x1 - d, y1 - d, x1, y1, cB
    Quad x1, y0, x1, y1, x1 - d, y1 - d, x1 - d, y0 + d, cR
End Sub

' Plate draws a plate with cut corners: a dark fill and a thin outline.
Public Sub Plate(x As Double, y As Double, w As Double, h As Double, cut As Double, fillCol As Integer, lineCol As Integer)
    fl(0) = Vec2(x + cut, y): fl(1) = Vec2(x + w - cut, y): fl(2) = Vec2(x + w, y + cut): fl(3) = Vec2(x + w, y + h - cut)
    fl(4) = Vec2(x + w - cut, y + h): fl(5) = Vec2(x + cut, y + h): fl(6) = Vec2(x, y + h - cut): fl(7) = Vec2(x, y + cut)
    FillPolygon fl, fillCol
    LineWidth 1.2
    Polygon fl, lineCol
End Sub

' Lozenge draws one filigree diamond of the band centred on x, y.
Sub Lozenge(x As Double, y As Double, w As Double, h As Double)
    Quad x - w, y, x, y - h, x + w, y, x, y + h, &H8A5A14
    Quad x - w * 0.55, y, x, y - h * 0.55, x + w * 0.55, y, x, y + h * 0.55, &HF6D880
End Sub

Sub Boss(x As Double, y As Double, ft As Integer, k As Integer)
    Dim i As Integer, a As Double, rr As Double
    For i = 0 To 7
        a = i * 0.7853981633974483 + 0.3927
        rr = 21 - (i And 1) * 6
        fl(i) = Vec2(x + rr * Cos(a), y + rr * Sin(a))
    Next
    FillPolygon fl, &H6A400C
    Circle x, y, 15.5, &HE8B84C, True
    Circle x, y, 15.5, &H8A5A14, False
    Circle x - 1, y - 1, 11, &HFFE9A0, True
    Circle x, y, 9, &H7A4C10, True
    Circle x, y, 7.2, jewel(k), True
    Circle x - 2.2, y - 2.4, 2.4, &HFFFFFF, True
End Sub

' DrawFrame paints the whole gold frame; cur lights one of the six jewels along the bottom.
Public Sub DrawFrame(ft As Integer, cur As Integer)
    Dim i As Integer, x As Double, glint As Double
    Ring 0, 0, 640, 480, 3, &H46280A, &H46280A, &H46280A, &H46280A
    Ring 3, 3, 637, 477, 11, &HFCE282, &HE8B84C, &H8C5A1A, &HAA7024
    Ring 14, 14, 626, 466, 14, &HD6A438, &HCE9A30, &HBA8628, &HC28E2C
    Ring 28, 28, 612, 452, 10, &H784C12, &H96601A, &HFCE282, &HE8B84C
    Ring 38, 38, 602, 462, 2, &H1E1208, &H1E1208, &H1E1208, &H1E1208
    For i = 0 To 22
        x = 44 + i * 24
        If x < 190 Or x > 450 Then
            Lozenge x + 12, 21, 8, 5.5
            Lozenge x + 12, 459, 8, 5.5
        End If
    Next
    For i = 0 To 16
        x = 66 + i * 22
        Lozenge 21, x, 5.5, 8
        Lozenge 619, x, 5.5, 8
    Next
    ' The glints slide along the top and the bottom band.
    glint = ((ft * 5) Mod 900) - 130
    Quad glint, 14, glint + 20, 14, glint + 8, 28, glint - 12, 28, &HFFF6D0
    Quad 640 - glint, 452, 660 - glint, 452, 648 - glint, 466, 628 - glint, 466, &HFFF6D0
    Boss 20, 20, ft, 0
    Boss 620, 20, ft, 2
    Boss 20, 460, ft, 4
    Boss 620, 460, ft, 5
    Plate 196, 5, 248, 30, 7, &H2A1608, &HF6D880
    TextSize 18
    DrawText 320 - 15 * 5.4, 11, "HALL OF MIRRORS", GOLD
    For i = 0 To 5
        x = 320 + (i - 2.5) * 30
        Circle x, 462, 12, &H6A400C, True
        Circle x, 462, 9, &H2A1608, True
        If i + 1 = cur Then
            Circle x, 462, 11, &HFFF0B0, False
            Circle x, 462, 7.5 + 0.8 * Sin(ft * 0.2), jewel(i), True
            Circle x - 2, 460, 2.2, &HFFFFFF, True
        Else
            Circle x, 462, 6, Mix(jewel(i), 0, 150), True
        End If
    Next
End Sub

' DrawGlass lays a slow sheen and a soft vignette over the picture.
Public Sub DrawGlass(ft As Integer)
    Dim i As Integer, g As Double = ((ft * 3) Mod 1100) - 300
    SetAlpha 0.07
    Quad 40 + g, 40, 100 + g, 40, 20 + g, 460, -40 + g, 460, &HFFFFFF
    SetAlpha 0.045
    Quad 120 + g, 40, 135 + g, 40, 95 + g, 460, 80 + g, 460, &HFFFFFF
    SetAlpha 0.05
    LineWidth 7
    For i = 0 To 8
        Rect 43 + i * 6, 43 + i * 6, 554 - i * 12, 414 - i * 12, &H10061C, False
    Next
    SetAlpha 1
End Sub

' KeyCap draws a key with its label and returns the x where the next item starts.
Function KeyCap(x As Integer, y As Integer, key As String, label As String) As Integer
    Dim kw As Integer = Len(key) * 8 + 10
    Rect x, y + 1, kw, 20, &H6A400C
    Rect x, y, kw, 18, &HF2D27A
    Rect x + 1, y + 1, kw - 2, 3, &HFFF3C4
    TextSize 13
    DrawText x + 5, y + 3, key, INK
    DrawText x + kw + 6, y + 3, label, &HDCE2F8
    Return x + kw + 6 + Len(label) * 78 \ 10 + 12
End Function

Public Sub DrawGuide()
    Dim x As Integer = 62
    SetAlpha 0.9
    Plate 52, 421, 536, 28, 6, &H0C0818, &H0C0818
    SetAlpha 1
    x = KeyCap(x, 426, "C", "camera")
    x = KeyCap(x, 426, "1-6", "effect")
    x = KeyCap(x, 426, "Space", "auto-cycle")
    x = KeyCap(x, 426, "F", "freeze")
    x = KeyCap(x, 426, "P", "photo")
End Sub

' DrawChips shows the effect, auto-cycle and freeze state, the camera state and the frame cost.
Public Sub DrawChips(idx As Integer, label As String, auto As Boolean, frozen As Boolean, camState As Integer, ms As Double)
    Dim w As Integer = 54 + Len(label) * 10
    Dim cam As String, ccol As Integer, msText As String, cw As Integer
    SetAlpha 0.93
    Plate 52, 52, w, 28, 7, &H0C0818, &H0C0818
    SetAlpha 1
    Circle 68, 66, 10, &HF2D27A, True
    TextSize 16
    DrawText 63, 58, "" & idx, INK
    DrawText 86, 58, label, GOLD
    TextSize 13
    SetAlpha 0.93
    Plate 52 + w + 8, 52, 78, 28, 7, &H0C0818, &H0C0818
    SetAlpha 1
    If auto Then DrawText 52 + w + 18, 59, "AUTO", &H8CF0A8 Else DrawText 52 + w + 18, 59, "MANUAL", &HB4BAD8
    If frozen Then
        SetAlpha 0.93
        Plate 52 + w + 94, 52, 78, 28, 7, &H0C0818, &H0C0818
        SetAlpha 1
        DrawText 52 + w + 104, 59, "FROZEN", &HFFB070
    End If
    If camState = 2 Then
        cam = "CAMERA LIVE": ccol = &H5CF28C
    ElseIf camState = 1 Then
        cam = "CAMERA WAITING": ccol = &HFFC85C
    Else
        cam = "NO CAMERA - DEMO SUBJECT": ccol = &HFF7A8C
    End If
    cw = 40 + Len(cam) * 8
    SetAlpha 0.93
    Plate 588 - cw, 52, cw, 28, 7, &H0C0818, &H0C0818
    SetAlpha 1
    Circle 588 - cw + 16, 66, 5.5, ccol, True
    DrawText 588 - cw + 28, 59, cam, &HE6EAFF
    If ms > 0 Then msText = (CInt(ms * 10) \ 10) & "." & (CInt(ms * 10) Mod 10) & " ms/frame" Else msText = "-- ms/frame"
    SetAlpha 0.93
    Plate 588 - 118, 86, 118, 24, 6, &H0C0818, &H0C0818
    SetAlpha 1
    DrawText 588 - 108, 91, msText, &H9AF0FF
End Sub
