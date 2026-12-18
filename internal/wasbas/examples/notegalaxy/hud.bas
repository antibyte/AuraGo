' hud.bas - the 2D layer over the 3D picture: chips (small labels on opaque plates, readable over any sky), the sun
' labels, the card of the selected note with its six bars, the search results, the input line and the help page.
Import Notes
Import Galaxy
Import Map
Import Scene
Import Camera
Public Const INK = &HEEF2FF
Public Const DIMINK = &HA8B4D8

' Chip draws a label on an opaque dark plate with a thin outline in the ink colour; it returns the width.
Public Function Chip(x As Integer, y As Integer, text As String, ink As Integer, bg As Integer, sz As Integer) As Integer
    Dim w As Integer = CInt(Len(text) * sz * 0.6) + 14, h As Integer = sz + 9
    SetAlpha 0.92
    Rect x, y, w, h, bg
    SetAlpha 0.6
    Rect x, y, w, h, ink, False
    SetAlpha 1
    TextSize sz
    DrawText x + 7, y + 4, text, ink
    Return w
End Function

' Plate is a larger panel for the cards. It is opaque: nothing behind it may be read through the bars and the text.
Public Sub Plate(x As Integer, y As Integer, w As Integer, h As Integer, edge As Integer)
    Rect x, y, w, h, &H090C1C
    SetAlpha 0.7
    Rect x, y, w, h, edge, False
    SetAlpha 0.16
    Rect x + 1, y + 1, w - 2, 2, &HFFFFFF
    SetAlpha 1
End Sub

Public Sub Say(x As Integer, y As Integer, text As String, ink As Integer, sz As Integer)
    TextSize sz
    SetAlpha 0.5
    DrawText x + 1, y + 1, text, &H000000
    SetAlpha 1
    DrawText x, y, text, ink
End Sub

' DrawModel is the model chip: AI ON DEMAND before anything is asked, AI WAITING while a job is pending at
' progress 0, AI LOADING n%, AI READY, and the banner of the fallback after error 92.
Public Sub DrawModel(modelReady As Boolean, progress As Double, asked As Boolean, banner As String)
    Dim s As String, w As Integer
    If banner <> "" Then
        w = CInt(Len(banner) * 6.6) + 14
        Chip SW - 10 - w, 10, banner, &HFFC860, &H3A2608, 11
        Exit Sub
    End If
    If modelReady Then
        s = "  AI READY"
        w = CInt(Len(s) * 6.6) + 14
        Chip SW - 10 - w, 10, s, &H8DF0C0, &H0B2A20, 11
        Circle SW - 10 - w + 9, 20, 2.5, &H8DF0C0
    ElseIf Not asked Then
        s = "AI ON DEMAND"
        w = CInt(Len(s) * 6.6) + 14
        Chip SW - 10 - w, 10, s, &HB8B0A0, &H1E1A14, 11
    ElseIf progress <= 0 Then
        s = "AI WAITING"
        w = CInt(Len(s) * 6.6) + 14
        Chip SW - 10 - w, 10, s, &H7AE8FF, &H08303C, 11
    Else
        s = "AI LOADING " & CInt(progress * 100) & "%"
        w = CInt(Len(s) * 6.6) + 14
        Chip SW - 10 - w, 10, s, &H7AE8FF, &H08303C, 11
        Rect SW - 10 - w + 3, 31, CInt((w - 6) * progress), 2, &H7AE8FF
    End If
End Sub

Public Sub DrawTitle(n As Integer, fitted As Integer)
    Dim w As Integer
    w = Chip(10, 10, "NOTE GALAXY", &HFFFFFF, &H141A38, 14)
    Chip 10, 38, n & " NOTES   6 SUNS", DIMINK, &H0C1024, 11
End Sub

' Glow paints a soft additive halo: stacked translucent discs, brightest in the middle.
Public Sub Glow(x As Double, y As Double, r As Double, col As Integer, boost As Double)
    Dim k As Integer, a As Double
    SetBlend 1
    For k = 1 To 20
        a = (0.011 + 0.003 * boost) * (1 + (20 - k) / 7)
        SetAlpha a
        Circle x, y, r * k / 20, col
    Next
    SetBlend 0
    SetAlpha 1
End Sub

' DrawSuns puts a label on each sun, with the number of notes that belong to it.
Public Sub DrawGlows(ft As Integer, theme As Integer)
    Dim t As Integer, m As Double, b As Double
    For t = 0 To NTH - 1
        Project sunX(t), sunY(t), sunZ(t)
        If pjOk AndAlso (focus < 0 OrElse t = focus) Then
            m = Metre(sunX(t), sunY(t), sunZ(t)) * 2.1
            b = 0
            If t = focus Then b = 0.8 * (0.5 + 0.5 * Sin(ft * 0.25)): m = Min(m, 70)
            Glow pjx, pjy, m, sunCol(t), b
        End If
    Next
End Sub

' The label obstacles of the frame: the card or the search panel and the rings of the hits. A sun label is never drawn
' across one of them.
Dim obx0(7) As Integer, oby0(7) As Integer, obx1(7) As Integer, oby1(7) As Integer, nOb As Integer

Sub AddOb(x0 As Integer, y0 As Integer, x1 As Integer, y1 As Integer)
    If nOb > 7 Then Exit Sub
    obx0(nOb) = x0: oby0(nOb) = y0: obx1(nOb) = x1: oby1(nOb) = y1
    nOb = nOb + 1
End Sub

' CardH is the height of the card of note i (DrawCard and the label obstacles use the same number).
Function CardH(i As Integer) As Integer
    Dim nl As Integer = Wrap(noteText(i), 36, 4)
    Return 54 + nl * 18 + 8 + NTH * 21 + 30
End Function

' LabelFree tells whether a label of width w at (x, y) touches no obstacle and none of the first n labels already placed.
Function LabelFree(x As Integer, y As Integer, w As Integer, lx() As Integer, ly() As Integer, lw() As Integer, n As Integer) As Boolean
    Dim k As Integer
    For k = 0 To nOb - 1
        If x < obx1(k) AndAlso x + w > obx0(k) AndAlso y < oby1(k) AndAlso y + 24 > oby0(k) Then Return False
    Next
    For k = 0 To n - 1
        If lw(k) > 0 AndAlso x < lx(k) + lw(k) + 4 AndAlso x + w + 4 > lx(k) AndAlso y < ly(k) + 26 AndAlso y + 26 > ly(k) Then Return False
    Next
    Return True
End Function

' DrawSuns puts a label on each sun, with the number of notes that belong to it. A label that would touch another label,
' the key bar, the card, the search panel or a hit ring is moved to the next free spot (above, below, beside the sun);
' with a card or a search panel open a sun that has no free spot goes without a label (the detected sun of a search
' always keeps one).
Public Sub DrawSuns(n As Integer, ft As Integer, theme As Integer, selected As Integer, hits As Boolean)
    Dim t As Integer, i As Integer, c As Integer, x As Integer, y As Integer, s As String, w As Integer, k As Integer
    Dim cxo(11) As Integer, cyo(11) As Integer, found As Boolean, px0 As Integer, py0 As Integer
    Dim lx(NTH - 1) As Integer, ly(NTH - 1) As Integer, lw(NTH - 1) As Integer
    nOb = 0
    If selected >= 0 Then AddOb 12, 96, 316, 96 + CardH(selected) + 4
    If hits Then
        AddOb 12, 96, 316, 96 + 36 + 34 + 26 + hitN * 56 + 10 + 4
        For k = 0 To hitN - 1
            Project cx(hitIdx(k)), cy(hitIdx(k)), cz(hitIdx(k))
            If pjOk Then AddOb CInt(pjx) - 34, CInt(pjy) - 34, CInt(pjx) + 34, CInt(pjy) + 28
        Next
    End If
    For t = 0 To NTH - 1
        Project sunX(t), sunY(t), sunZ(t)
        lw(t) = 0
        If pjOk AndAlso (focus < 0 OrElse t = focus) AndAlso pjx > 10 AndAlso pjx < SW - 10 AndAlso pjy > 50 AndAlso pjy < SH - 10 Then
            c = 0
            For i = 0 To n - 1
                If placed(i) = 1 AndAlso sunOf(i) = t Then c = c + 1
            Next
            s = thName(t) & "  " & c
            w = CInt(Len(s) * 7.2) + 14
            px0 = CInt(pjx): py0 = CInt(pjy)
            ' the spots, in order of preference: above, below, further above, further below, beside the sun
            cxo(0) = -w \ 2: cyo(0) = -46
            cxo(1) = -w \ 2: cyo(1) = 28
            cxo(2) = -w \ 2: cyo(2) = -72
            cxo(3) = -w \ 2: cyo(3) = 54
            cxo(4) = 34: cyo(4) = -12
            cxo(5) = -w - 34: cyo(5) = -12
            cxo(6) = 34: cyo(6) = -40
            cxo(7) = -w - 34: cyo(7) = -40
            cxo(8) = 34: cyo(8) = 16
            cxo(9) = -w - 34: cyo(9) = 16
            cxo(10) = -w \ 2: cyo(10) = -98
            cxo(11) = -w \ 2: cyo(11) = 80
            found = False
            For k = 0 To 11
                x = Max(6, Min(SW - w - 6, px0 + cxo(k)))
                y = Max(60, Min(SH - 60, py0 + cyo(k)))
                If LabelFree(x, y, w, lx, ly, lw, t) Then found = True: Exit For
            Next
            If Not found AndAlso (nOb = 0 OrElse t = focus) Then
                x = Max(6, Min(SW - w - 6, px0 + cxo(0)))
                y = Max(60, Min(SH - 60, py0 + cyo(0)))
                found = True
            End If
            If found Then
                lx(t) = x: ly(t) = y: lw(t) = w
                Chip x, y, s, sunCol(t), &H090C1C, 12
                If theme = t Then Rect x, y + 21, w, 2, sunCol(t)
            End If
        End If
    Next
End Sub

' DrawProgress shows the build while the suns are already in the sky.
Public Sub DrawProgress(done As Integer, total As Integer, text As String)
    Dim w As Integer = 360, x As Integer = (SW - 360) \ 2
    Plate x, SH - 104, w, 56, &H5A6AB0
    Say x + 16, SH - 96, text, INK, 14
    Rect x + 16, SH - 70, w - 32, 6, &H1A2040
    Rect x + 16, SH - 70, CInt((w - 32) * done / Max(1, total)), 6, &H7AE8FF
End Sub

' DrawCard is the selected note: its text and six bars, one per sun (shares of the pull, adding up to 100%).
Public Sub DrawCard(i As Integer, ft As Integer)
    Dim t As Integer, nl As Integer, k As Integer, y As Integer, h As Integer, v As Double, c As Integer, w As Integer
    Dim x As Integer = 12, cw As Integer = 300, lab As String
    nl = Wrap(noteText(i), 36, 4)
    h = CardH(i)
    Dim y0 As Integer = 96
    c = &HDDE4FF
    If sunOf(i) >= 0 Then c = sunCol(sunOf(i))
    Plate x, y0, cw, h, c
    Say x + 14, y0 + 10, "NOTE " & (i + 1), DIMINK, 11
    If sunOf(i) >= 0 Then lab = "nearest sun  " & thName(sunOf(i)) Else lab = "no sun matched"
    Say x + 14, y0 + 26, lab, c, 12
    y = y0 + 50
    For k = 0 To nl - 1
        Say x + 14, y, wrapT(k), INK, 13
        y = y + 18
    Next
    y = y + 8
    For t = 0 To NTH - 1
        v = wt(i * NTH + t)
        Say x + 14, y, thName(t), sunCol(t), 11
        Rect x + 108, y + 2, 170, 8, &H161C3A
        w = Max(1, CInt(170 * v))
        Rect x + 108, y + 2, w, 8, sunCol(t)
        SetAlpha 0.3
        Rect x + 108, y + 2, w, 2, &HFFFFFF
        SetAlpha 1
        y = y + 21
    Next
    If noteKey(i) Then
        Say x + 14, y, "placed by keyword match: the model could not read it", &HFFC860, 10
    Else
        Say x + 14, y, "bars: shares of the pull, not a certainty", DIMINK, 10
    End If
    Project cx(i), cy(i), cz(i)
    If pjOk Then
        SetAlpha 0.5
        Line CInt(pjx), CInt(pjy), x + cw, y0 + 38, c
        SetAlpha 1
    End If
End Sub

Public Sub DrawInput(label As String, text As String, ft As Integer)
    Dim s As String = text, w As Integer
    If Len(s) > 74 Then s = Right(s, 74)
    Rect 10, SH - 38, SW - 20, 28, &H070A18
    SetAlpha 0.8
    Rect 10, SH - 38, SW - 20, 28, &H7AE8FF, False
    SetAlpha 1
    w = Chip(10, SH - 38, label, &H7AE8FF, &H08303C, 12)
    TextSize 14
    DrawText 24 + w, SH - 32, s, INK
    If (ft And 16) < 10 Then Rect 24 + w + Len(s) * 8.4, SH - 31, 8, 15, &H7AE8FF
    Say SW - 214, SH - 62, "Enter sends   Esc cancels", DIMINK, 11
End Sub

Public Sub DrawHint()
    Chip 10, SH - 32, "ARROWS / TAB select    / search    N new note    M measure    H help", DIMINK, &H0C1024, 11
End Sub

Public Sub DrawNotice(text As String)
    Dim w As Integer = CInt(Len(text) * 6.6) + 14, x As Integer
    x = (SW - w) \ 2
    Chip x, 70, text, &HFFE070, &H2A2208, 11
End Sub
