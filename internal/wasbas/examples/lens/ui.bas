' ui.bas - the small drawing helpers of Lens: easing, text with a shadow, chips, plates, rounded frames and the
' glass look (a dark panel, a glowing edge, corner marks and a faint sheen).
Public Const AC = &H5CE8FF
Public Const INK = &HEEF2FF
Public Const DIM1 = &H9AA6D0
Public Const AMB = &HFFC860
Public Const MINT = &H8DF0C0
Public Const PI = 3.14159265
Public Dim dot As String = Chr(183)

Public Function Clamp01(x As Double) As Double
    If Not (x >= 0) Then Return 0
    If x > 1 Then Return 1
    Return x
End Function

Public Function Smooth(x As Double) As Double
    Dim k As Double = Clamp01(x)
    Return k * k * (3 - 2 * k)
End Function

Public Function EaseOut(x As Double) As Double
    Dim k As Double = 1 - Clamp01(x)
    Return 1 - k * k * k
End Function

Public Sub Say(x As Integer, y As Integer, text As String, ink As Integer, sz As Integer)
    TextSize sz
    SetAlpha 0.5
    DrawText x + 1, y + 1, text, &H000000
    SetAlpha 1
    DrawText x, y, text, ink
End Sub

' Chip draws a label on a dark plate with a thin outline in the ink colour; it returns the width.
Public Function Chip(x As Integer, y As Integer, text As String, ink As Integer, bg As Integer, sz As Integer) As Integer
    Dim w As Integer = CInt(Len(text) * sz * 0.6) + 14, h As Integer = sz + 9
    SetAlpha 0.94
    Rect x, y, w, h, bg
    SetAlpha 0.6
    Rect x, y, w, h, ink, False
    SetAlpha 1
    TextSize sz
    DrawText x + 7, y + 4, text, ink
    Return w
End Function

Public Sub Plate(x As Integer, y As Integer, w As Integer, h As Integer, edge As Integer)
    Rect x, y, w, h, &H090C1C
    SetAlpha 0.6
    Rect x, y, w, h, edge, False
    SetAlpha 0.12
    Rect x + 1, y + 1, w - 2, 2, &HFFFFFF
    SetAlpha 1
End Sub

' RFill paints a solid rounded box (full opacity only: the parts overlap).
Public Sub RFill(x As Integer, y As Integer, w As Integer, h As Integer, r As Integer, col As Integer)
    Rect x + r, y, w - 2 * r, h, col
    Rect x, y + r, w, h - 2 * r, col
    Circle x + r, y + r, r, col
    Circle x + w - r - 1, y + r, r, col
    Circle x + r, y + h - r - 1, r, col
    Circle x + w - r - 1, y + h - r - 1, r, col
End Sub

Sub Arc(cx As Double, cy As Double, r As Double, a0 As Double, col As Integer)
    Dim k As Integer, a As Double
    For k = 0 To 5
        a = a0 + k * PI / 12
        Line cx + r * Cos(a), cy + r * Sin(a), cx + r * Cos(a + PI / 12), cy + r * Sin(a + PI / 12), col
    Next
End Sub

' RLine strokes the outline of a rounded box with the current line width and alpha.
Public Sub RLine(x As Integer, y As Integer, w As Integer, h As Integer, r As Integer, col As Integer)
    Line x + r, y, x + w - r, y, col
    Line x + r, y + h, x + w - r, y + h, col
    Line x, y + r, x, y + h - r, col
    Line x + w, y + r, x + w, y + h - r, col
    Arc x + r, y + r, r, PI, col
    Arc x + w - r, y + r, r, 1.5 * PI, col
    Arc x + w - r, y + h - r, r, 0, col
    Arc x + r, y + h - r, r, 0.5 * PI, col
End Sub

' Glass strokes a rounded frame as a glowing edge: two wide faint passes and one thin bright one.
Public Sub Glass(x As Integer, y As Integer, w As Integer, h As Integer, r As Integer, col As Integer, glow As Double)
    SetBlend 1
    LineWidth 7
    SetAlpha 0.07 * glow
    RLine x, y, w, h, r, col
    LineWidth 3.5
    SetAlpha 0.14 * glow
    RLine x, y, w, h, r, col
    SetBlend 0
    LineWidth 1.5
    SetAlpha 0.85
    RLine x, y, w, h, r, col
    LineWidth 1
    SetAlpha 1
End Sub

' Corners draws the four corner marks of a viewfinder around the box.
Public Sub Corners(x As Integer, y As Integer, w As Integer, h As Integer, n As Integer, col As Integer, a As Double)
    SetAlpha a
    LineWidth 3
    Line x, y + n, x, y, col
    Line x, y, x + n, y, col
    Line x + w - n, y, x + w, y, col
    Line x + w, y, x + w, y + n, col
    Line x + w, y + h - n, x + w, y + h, col
    Line x + w, y + h, x + w - n, y + h, col
    Line x + n, y + h, x, y + h, col
    Line x, y + h, x, y + h - n, col
    LineWidth 1
    SetAlpha 1
End Sub

' Meter draws a small bar (display only) filled to the fraction f.
Public Sub Meter(x As Integer, y As Integer, w As Integer, h As Integer, f As Double, col As Integer)
    Rect x, y, w, h, &H1A2240
    If f > 0 Then Rect x, y, Max(1, CInt(w * Clamp01(f))), h, col
End Sub
