' marks.bas - the search panel with its three hits, the number badges on the hit stars and the flash of a note that
' arrives on the outer ring while the model embeds the notes.
Import Notes
Import Galaxy
Import Map
Import Scene
Import Camera
Import Hud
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
' The ring around the star is the thin 3D ring of scene.bas; here only the number badge is drawn, beside it.
Public Sub DrawHitMarks(ft As Integer)
    Dim k As Integer, j As Integer, r As Double, bx As Double, by As Double
    For k = 0 To hitN - 1
        j = hitIdx(k)
        Project cx(j), cy(j), cz(j)
        If pjOk Then
            r = Max(10, 0.4 * (1 + 0.18 * Sin(ft * 0.3 + k)) * Metre(cx(j), cy(j), cz(j)))
            bx = pjx + r * 0.8: by = pjy - r * 0.8
            Circle bx, by, 7, &H241C08
            Circle bx, by, 7, &HFFE070, False
            Say CInt(bx) - 3, CInt(by) - 6, "" & (k + 1), &HFFE070, 11
        End If
    Next
End Sub

' DrawArrivals lights the moment a note arrives on the outer ring: a soft flash and a ring that widens and fades.
Public Sub DrawArrivals(ft As Integer, n As Integer)
    Dim i As Integer, age As Integer, f As Double
    For i = 0 To n - 1
        age = ft - bornF(i)
        If placed(i) = 0 AndAlso age >= 0 AndAlso age < 24 Then
            Project cx(i), cy(i), cz(i)
            If pjOk Then
                f = 1 - age / 24
                Glow pjx, pjy, 8 + 40 * f, &HB4CDFF, 1.4
                SetAlpha 0.55 * f
                Circle pjx, pjy, 5 + age * 1.6, &HDCE8FF, False
                SetAlpha 1
            End If
        End If
    Next
End Sub
