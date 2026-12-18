' hud.bas - the 2D layer over the 3D picture: chips (small labels on opaque plates, readable over any sky), the sun
' labels, the card of the selected note with its six bars, the search results, the input line and the help page.
Import Notes
Import Galaxy
Import Map
Import Scene
Const INK = &HEEF2FF
Const DIMINK = &HA8B4D8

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

' Plate is a larger translucent panel for the cards.
Sub Plate(x As Integer, y As Integer, w As Integer, h As Integer, edge As Integer)
    SetAlpha 0.9
    Rect x, y, w, h, &H090C1C
    SetAlpha 0.7
    Rect x, y, w, h, edge, False
    SetAlpha 0.16
    Rect x + 1, y + 1, w - 2, 2, &HFFFFFF
    SetAlpha 1
End Sub

Sub Say(x As Integer, y As Integer, text As String, ink As Integer, sz As Integer)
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
Sub Glow(x As Double, y As Double, r As Double, col As Integer, boost As Double)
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

Public Sub DrawSuns(n As Integer, ft As Integer, theme As Integer)
    Dim t As Integer, i As Integer, c As Integer, x As Integer, y As Integer, s As String, w As Integer, u As Integer
    Dim lx(NTH - 1) As Integer, ly(NTH - 1) As Integer, lw(NTH - 1) As Integer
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
            x = Max(6, Min(SW - w - 6, CInt(pjx) - w \ 2))
            y = Max(60, Min(SH - 60, CInt(pjy) - 46))
            For u = 0 To t - 1
                If lw(u) > 0 AndAlso Abs(lx(u) - x) < Max(lw(u), w) AndAlso Abs(ly(u) - y) < 24 Then y = ly(u) + 26
            Next
            lx(t) = x: ly(t) = y: lw(t) = w
            Chip x, y, s, sunCol(t), &H090C1C, 12
            If theme = t Then Rect x, y + 21, w, 2, sunCol(t)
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
    h = 54 + nl * 18 + 8 + NTH * 21 + 30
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
    Say x + 14, y, "bars: shares of the pull, not a certainty", DIMINK, 10
    Project cx(i), cy(i), cz(i)
    If pjOk Then
        SetAlpha 0.5
        Line CInt(pjx), CInt(pjy), x + cw, y0 + 38, c
        SetAlpha 1
    End If
End Sub

' DrawHits lists the three best matches of a search and names the sun the query itself points at.
Public Sub DrawHits(q As String, theme As Integer, ft As Integer, selected As Integer)
    Dim k As Integer, nl As Integer, j As Integer, y As Integer, x As Integer = 12, c As Integer, h As Integer, m As Integer
    Dim y0 As Integer = 96, lab As String
    nl = Wrap(q, 36, 2)
    h = 36 + nl * 17 + 26 + hitN * 56 + 10
    Plate x, y0, 300, h, &HFFE070
    Say x + 14, y0 + 10, "SEARCH", DIMINK, 11
    y = y0 + 28
    For k = 0 To nl - 1
        lab = wrapT(k)
        If k = 0 Then lab = Chr(34) & lab
        If k = nl - 1 Then lab = lab & Chr(34)
        Say x + 14, y, lab, INK, 13
        y = y + 17
    Next
    If theme >= 0 Then
        Say x + 14, y + 4, "detected theme  " & thName(theme), sunCol(theme), 12
    Else
        Say x + 14, y + 4, "no theme word found", DIMINK, 12
    End If
    y = y + 28
    For k = 0 To hitN - 1
        j = hitIdx(k)
        c = &HFFE070
        If j = selected Then c = &HFFFFFF
        Circle x + 24, y + 12, 9, &H241C08
        Circle x + 24, y + 12, 9, c, False
        Say x + 20, y + 5, "" & (k + 1), c, 12
        nl = Wrap(noteText(j), 30, 3)
        For m = 0 To nl - 1
            Say x + 44, y + m * 16, wrapT(m), INK, 12
        Next
        y = y + 56
    Next
End Sub

' DrawHitMarks numbers the three best matches on the stars themselves, so the list and the picture belong together.
Public Sub DrawHitMarks(ft As Integer)
    Dim k As Integer, j As Integer, r As Double
    For k = 0 To hitN - 1
        j = hitIdx(k)
        Project cx(j), cy(j), cz(j)
        If pjOk Then
            r = 13 + 2 * Sin(ft * 0.3 + k)
            SetAlpha 0.85
            Circle pjx, pjy, r, &HFFE070, False
            Circle pjx, pjy, r + 1, &H241C08, False
            SetAlpha 1
            Circle pjx + r * 0.7, pjy - r * 0.7, 7, &H241C08
            Circle pjx + r * 0.7, pjy - r * 0.7, 7, &HFFE070, False
            Say CInt(pjx + r * 0.7) - 3, CInt(pjy - r * 0.7) - 6, "" & (k + 1), &HFFE070, 11
        End If
    Next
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

' DrawHelp covers the picture with the how-it-works page; it also says what to expect and what not to.
Public Sub DrawHelp(real As Boolean)
    Dim i As Integer, y As Integer = 74, t() As String
    SetAlpha 0.82
    Rect 0, 0, SW, SH, &H000000
    SetAlpha 1
    Plate 70, 30, 660, 540, &H7A8AD0
    Say 96, 46, "NOTE GALAXY", &HFFFFFF, 20
    t = {"Every note is turned into 3072 numbers by an AI model (needle3). The program", "centres them, keeps their 16 strongest directions and compares each note with", "six anchor texts, one per sun. The closer a note is to an anchor, the closer it", "sits to that sun. Search embeds your words the same way and flies to the top 3.", "", "ARROWS / TAB select a note       click a star, drag to turn, wheel to zoom", "/ search the notes               N add a note of your own", "M measure (prints to the output)   Space stops the slow turn   H closes this page", "", "WHAT TO EXPECT", "English works best. In a quick test about 7 of 10 English notes landed at the", "sun they were written for. German is much less reliable.", "The groups are tendencies around the suns, not clean clusters.", "A note about anything else lands at the nearest sun.", "The map shifts when it is refitted after you add many notes; the suns stay.", "Search is the stronger half. Each new note takes a moment to embed.", "", "WITHOUT THE MODEL", "Notes are placed by keyword match and search counts shared words. The", "picture is the same, but it only knows the words in its own lists."}
    For i = 0 To 19
        If t(i) = "WHAT TO EXPECT" OrElse t(i) = "WITHOUT THE MODEL" Then
            Say 96, y, t(i), &HFFD070, 13
        ElseIf i >= 5 AndAlso i <= 7 Then
            Say 96, y, t(i), &H9AE8FF, 13
        Else
            Say 96, y, t(i), INK, 13
        End If
        y = y + 21
    Next
    Say 96, 540, "Press any key to close.", DIMINK, 12
End Sub
