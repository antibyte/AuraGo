' status.bas - the status strip along the bottom of the viewscreen.
Import Deck

Dim hx(3) As Integer, hw(3) As Integer
Const SY = 342

' Slot draws one clickable chip that ends at x (right edge), remembers its place as slot n and returns its left edge.
Function Slot(n As Integer, x As Integer, s As String, ink As Integer, bg As Integer, extra As Integer) As Integer
    Dim w As Integer = CInt(Len(s) * 8.4) + 14 + extra
    x = x - w
    hx(n) = x: hw(n) = w
    Chip x, SY, s, ink, bg, 14
    Return x - 6
End Function

' StatusClick tells which chip a click at (mx, my) hit: 1 microphone, 2 hint, 3 confirm, 4 help, 0 none.
Public Function StatusClick(mx As Integer, my As Integer) As Integer
    Dim i As Integer
    If my < SY OrElse my > SY + 23 Then Return 0
    For i = 0 To 3
        If mx >= hx(i) AndAlso mx < hx(i) + hw(i) Then Return i + 1
    Next
    Return 0
End Function

' DrawStatus draws the status strip along the bottom of the viewscreen: the model on the left; on the right the clickable
' chips for the microphone, the hint, the confirm switch and the help.
Public Sub DrawStatus(modelReady As Boolean, progress As Double, asked As Boolean, hint As String, confirm As Boolean)
    Dim x As Integer = 944, y As Integer = SY
    If banner <> "" Then
        Chip 16, y, banner, &HFFC24A, &H3A2608, 14
    ElseIf modelReady Then
        Chip 16, y, "   AI READY", &H8DF0C0, &H0B2A20, 14
        Circle 28, y + 11, 3, &H8DF0C0
    ElseIf Not asked Then
        Chip 16, y, "AI ON DEMAND", &HB8B0A0, &H1E1A14, 14
    Else
        Chip 16, y, "AI LOADING " & CInt(progress * 100) & " %", &H79E0FF, &H08303C, 14
    End If
    x = Slot(3, x, "?", &HFFFFFF, &H1A2A4A, 0)
    If confirm Then
        x = Slot(2, x, "CONFIRM ON", &HFFC24A, &H3A2608, 0)
    Else
        x = Slot(2, x, "CONFIRM off", &H9AA9D0, &H10162A, 0)
    End If
    x = Slot(1, x, "HINT " & hint, &H9AA9D0, &H10162A, 0)
    If micNote <> "" Then
        x = Slot(0, x, micNote, &HFFC24A, &H3A2608, 0)
    ElseIf micOn Then
        x = Slot(0, x, "MIC ON", &HFF8AE0, &H2A0C26, 62)
        SetAlpha 0.9
        Rect hx(0) + hw(0) - 62, y + 7, 52, 8, &H1A1030
        Rect hx(0) + hw(0) - 62, y + 7, CInt(52 * Min(Max(micLvl, 0), 1)), 8, &HFF8AE0
        SetAlpha 1
    Else
        x = Slot(0, x, "MIC OFF", &H9AA9D0, &H10162A, 0)
    End If
End Sub
