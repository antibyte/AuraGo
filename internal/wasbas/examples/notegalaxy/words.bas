' words.bas - the fallback without a model: keyword placement and word-overlap search, plus the M key's measurement. The
' picture is made the same way as with the model (memberships, then the mix of the suns), but the memberships come
' from word lists: a note that contains none of them stays near the centre.
Import Notes
Import Galaxy
Import Map
Dim qw(11) As String

' PlaceKeyword is the fallback: memberships come from how many theme keywords a note contains, so a note
' without any keyword stays near the centre. The same position formula then keeps the picture alike.
Public Sub PlaceKeyword(i As Integer)
    Dim t As Integer, h(NTH - 1) As Double, best As Integer
    For t = 0 To NTH - 1
        h(t) = Hits(noteText(i), t) * TEMP / 0.35
        If h(t) > h(best) Then best = t
    Next
    Soften h, wt, i * NTH
    If h(best) = 0 Then sunOf(i) = -1 Else sunOf(i) = best
    px(i) = 0: py(i) = 0: pz(i) = 0
    For t = 0 To NTH - 1
        px(i) = px(i) + wt(i * NTH + t) * sunV(t * 3)
        py(i) = py(i) + wt(i * NTH + t) * sunV(t * 3 + 1)
        pz(i) = pz(i) + wt(i * NTH + t) * sunV(t * 3 + 2)
    Next
    px(i) = px(i) + (Hsh(i, 1, 5) / 255 - 0.5) * 0.4
    py(i) = py(i) + (Hsh(i, 2, 5) / 255 - 0.5) * 0.4
    pz(i) = pz(i) + (Hsh(i, 3, 5) / 255 - 0.5) * 0.4
End Sub

' SearchWords is the fallback search: the share of the query's words that a note contains, plus the same 0.5 times
' the shared-sun term, with the query's suns taken from its keywords.
Public Sub SearchWords(q As String, n As Integer)
    Dim t As Integer, j As Integer, w As Integer, nw As Integer, ov As Integer, m As Double
    Dim h(NTH - 1) As Double, sc(MAXN - 1) As Double, s As String, word As String, ch As String
    s = LCase(q) & " "
    For w = 1 To Len(s)
        ch = Mid(s, w, 1)
        If ch >= "a" AndAlso ch <= "z" Then
            word = word & ch
        Else
            If Len(word) >= 4 AndAlso nw < 12 Then qw(nw) = Left(word, 5): nw = nw + 1
            word = ""
        End If
    Next
    detTheme = -1
    For t = 0 To NTH - 1
        h(t) = Hits(q, t)
        If h(t) > 0 AndAlso (detTheme < 0 OrElse h(t) > h(detTheme)) Then detTheme = t
        h(t) = h(t) * TEMP / 0.35
    Next
    Soften h, wq, 0
    For j = 0 To n - 1
        ov = 0
        For w = 0 To nw - 1
            If InStr(1, " " & Plain(noteText(j)), " " & qw(w)) > 0 Then ov = ov + 1
        Next
        m = 0
        For t = 0 To NTH - 1
            m = m + wq(t) * wt(j * NTH + t)
        Next
        If nw > 0 Then sc(j) = ov / nw + BETA * m Else sc(j) = BETA * m
    Next
    TopThree sc, n
End Sub

' Measure prints one line per bundled note and the two scores the author checks: how many notes sit at the sun
' they were written for, and how many have a nearest neighbour (in 3D) of the same intended theme.
Public Sub Measure(real As Boolean)
    Dim i As Integer, j As Integer, a As Integer, k As Integer, nb As Integer, d As Double, bd As Double, lab As String
    For i = 0 To NBUNDLE - 1
        If sunOf(i) >= 0 Then lab = LCase(thName(sunOf(i))) Else lab = "none"
        Print "NOTE " & i & " " & LCase(thName(noteMeant(i))) & " " & lab
        If sunOf(i) = noteMeant(i) Then a = a + 1
        bd = 1E+30
        For j = 0 To NBUNDLE - 1
            If j <> i Then
                d = (px(i) - px(j)) * (px(i) - px(j)) + (py(i) - py(j)) * (py(i) - py(j)) + (pz(i) - pz(j)) * (pz(i) - pz(j))
                If d < bd Then bd = d: nb = j
            End If
        Next
        If noteMeant(nb) = noteMeant(i) Then k = k + 1
    Next
    Print "MEASURE anchor=" & a & "/" & NBUNDLE & " k1=" & k & "/" & NBUNDLE
End Sub
