' hud.bas - everything below and around the painting: the parchment log with its typewriter reveal, the input line,
' the chips (small labels that are opaque enough to read over any picture) and the model chip.
Import Scroll
Import World
Import Words
Public Const INK = &H2A1A0E
Public Const BRASS = &HD2A94A
Public Const BRASSDIM = &H8A6E2C
Public Dim parch As Integer
Dim px(74, 199) As Integer

' Chip draws a label with an opaque dark plate and returns its width.
Public Function Chip(x As Integer, y As Integer, text As String, ink As Integer, bg As Integer, sz As Integer) As Integer
    Dim w As Integer = CInt(Len(text) * sz * 0.6) + 12, h As Integer = sz + 8
    SetAlpha 0.94
    Rect x, y, w, h, bg
    SetAlpha 0.55
    Rect x, y, w, h, ink, False
    SetAlpha 0.18
    Rect x + 1, y + 1, w - 2, 2, &HFFFFFF
    SetAlpha 1
    TextSize sz
    DrawText x + 6, y + 4, text, ink
    Return w
End Function

' BakeParchment paints the log paper once: warm fibres, blotches, burnt and torn edges (transparent pixels).
Public Sub BakeParchment()
    Dim x As Integer, y As Integer, d As Integer, v As Integer, r As Integer, g As Integer, b As Integer
    For y = 0 To 74
        For x = 0 To 199
            d = Min(Min(x, y), Min(199 - x, 74 - y))
            v = Hsh(x \ 6, y \ 6, 5) \ 6 + Hsh(x, y, 9) \ 14 + Hsh(0, y, 3) \ 20 - 14
            r = 226 + v - (x - 100) \ 40: g = 205 + v - (y - 37) \ 30: b = 158 + v * 3 \ 4
            If d < 7 Then
                r = r - (7 - d) * 11: g = g - (7 - d) * 13: b = b - (7 - d) * 15
            End If
            If d < Hsh(x, y, 11) \ 40 Then
                px(y, x) = -1
            Else
                px(y, x) = RGB(Min(255, Max(r, 40)), Min(255, Max(g, 28)), Min(255, Max(b, 20)))
            End If
        Next
    Next
    parch = CreateImage(200, 75)
    SetImagePixels parch, px
End Sub

' DrawBase paints the leather strip under the picture and the parchment on it.
Public Sub DrawBase()
    Dim i As Integer
    Rect 0, 288, 640, 192, &H1E140C
    For i = 0 To 5
        SetAlpha 0.05 + 0.02 * i
        Rect 0, 288 + i * 5, 640, 5, &H000000
    Next
    SetAlpha 1
    Rect 0, 286, 640, 4, &H3A2712
    Rect 0, 286, 640, 1, BRASS
    Rect 0, 290, 640, 1, &H0A0604
    For i = 0 To 31
        Circle 10 + i * 20, 288, 1.8, BRASSDIM
    Next
    SetAlpha 0.5
    Rect 14, 301, 400, 150, &H000000
    SetAlpha 1
    DrawImage parch, 8, 295, 404, 152
End Sub

' DrawLog shows the last eight lines; the newest are still being typed.
Public Sub DrawLog(ft As Integer, thinking As Boolean)
    Dim i As Integer, k As Integer, y As Integer, v As Integer, last As Integer = logN - 1, first As Integer
    If thinking Then first = Max(0, logN - 6) Else first = Max(0, logN - 7)
    Dim col As Integer, row As Integer
    TextSize 13
    For i = first To last
        k = i Mod LOGKEEP
        row = i - first
        y = 308 + row * 17
        v = Min(Len(logT(k)), shown - logO(k))
        Select Case logK(k)
            Case 1
                col = &H8A2A1A
            Case 2
                col = &H2C4F72
            Case Else
                col = INK
        End Select
        If v > 0 Then
            SetAlpha 0.16
            DrawText 27, y + 1, Left(logT(k), v), &H000000
            SetAlpha 1
            DrawText 26, y, Left(logT(k), v), col
        End If
        If v >= 0 AndAlso v < Len(logT(k)) AndAlso (ft And 4) = 0 Then Rect 26 + v * 7.8, y + 1, 6, 12, col
    Next
    If thinking Then
        row = logN - first
        For i = 0 To 2
            Circle 32 + i * 14, 314 + row * 17 + CInt(Sin(ft * 0.45 + i * 1.1) * 3), 2.6, &H5A3E22
        Next
    End If
End Sub

' DrawInput is the line where you type, with a blinking cursor.
Public Sub DrawInput(text As String, ft As Integer, idle As Boolean)
    Dim s As String = text
    If Len(s) > 44 Then s = Right(s, 44)
    Rect 8, 452, 404, 24, &H0C0806
    Rect 8, 452, 404, 24, &H6A5224, False
    Rect 9, 453, 402, 1, &H3A2C14
    TextSize 14
    DrawText 18, 456, ">", BRASS
    If idle Then DrawText 34, 456, s, &HF2E4C0 Else DrawText 34, 456, s, &H7A6A4A
    If idle AndAlso (ft And 16) < 10 Then Rect 34 + Len(s) * 8.4, 457, 8, 14, BRASS
End Sub
