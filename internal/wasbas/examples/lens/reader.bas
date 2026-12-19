' reader.bas - the READ panel and the scene caption under the lens. The text items of the model are joined in its order
' (Store.BuildRead) and typed out letter by letter; the caption shows only the scene fields that are present.
Import Store
Import Ui
Public Const CPS = 30
Dim wl(3) As String, wo(3) As Integer, wn As Integer

' Wrap breaks a text greedily into at most three lines of maxc characters (wl holds the lines, wo their offsets).
Sub Wrap(s As String, maxc As Integer)
    Dim pos As Integer = 1, take As Integer, k As Integer
    wn = 0
    Do While pos <= Len(s) AndAlso wn < 3
        If Len(s) - pos + 1 <= maxc Then
            take = Len(s) - pos + 1
        Else
            k = pos + maxc
            Do While k > pos AndAlso Mid(s, k, 1) <> " "
                k = k - 1
            Loop
            If k = pos Then take = maxc Else take = k - pos
        End If
        wl(wn) = Mid(s, pos, take): wo(wn) = pos - 1
        wn = wn + 1
        pos = pos + take
        If Mid(s, pos, 1) = " " Then pos = pos + 1
    Loop
End Sub

' Typed is how many letters of the read text are on screen.
Public Function Typed() As Integer
    Return Clampi(CInt((tt - t0 - 0.5) * CPS), 0, Len(rd(sel)))
End Function

' DrawCaption shows the scene caption from the fields that are present; an absent field shows nothing.
Public Sub DrawCaption()
    Dim s As String = ""
    If Not lyS Then Exit Sub
    If scBg(sel) <> "" Then s = scBg(sel)
    If scSty(sel) <> "" Then
        If s <> "" Then s = s & " " & dot & " "
        s = s & scSty(sel)
    End If
    If s = "" Then Exit Sub
    Say LX + 6, 446, "SCENE", AC, 14
    Say LX + 66, 445, s, INK, 16
End Sub

' DrawRead is the READ panel: the text items in the model's order, joined, typed out letter by letter.
Public Sub DrawRead()
    Dim s As String = rd(sel), typ As Integer = Typed(), sz As Integer, maxc As Integer, j As Integer, shown As Integer, y As Integer
    Dim cw As Double
    Plate LX, 466, LW, 64, AMB
    Rect LX, 466, 66, 64, &H2A2008
    Say LX + 9, 487, "READ", AMB, 20
    If Not lyT Then
        Say LX + 82, 488, "Text layer off (press 2)", DIM1, 18
        Exit Sub
    End If
    If s = "" AndAlso rdU(sel) <> "" Then
        Say LX + 82, 478, "unclear - the model's guess, not read text:", DIM1, 14
        Say LX + 82, 497, rdU(sel), DIM1, 20
        Exit Sub
    End If
    If s = "" Then
        If sel = CAMS AndAlso srcT(sel) = 0 Then
            Say LX + 82, 488, "SPACE takes a snapshot, ENTER reads it", DIM1, 18
        ElseIf srcT(sel) = 1 Then
            Say LX + 82, 488, "No text found in this picture", DIM1, 18
        Else
            Say LX + 82, 488, "No text in the prepared result", DIM1, 18
        End If
        Exit Sub
    End If
    sz = 24: maxc = 35
    If Len(s) > 35 Then sz = 20: maxc = 42
    If Len(s) > 84 Then sz = 16: maxc = 52
    cw = sz * 0.6
    Wrap s, maxc
    y = 466 + (64 - wn * (sz + 4)) \ 2 + 1
    For j = 0 To wn - 1
        shown = Clampi(typ - wo(j), 0, Len(wl(j)))
        If shown > 0 Then Say LX + 82, y + j * (sz + 4), Left(wl(j), shown), &HFFFFFF, sz
        If typ >= wo(j) AndAlso typ <= wo(j) + Len(wl(j)) AndAlso (j = wn - 1 OrElse typ < wo(j + 1)) AndAlso typ < Len(s) Then
            SetAlpha 0.5 + 0.5 * Sin(tt * 12)
            Rect LX + 82 + CInt(shown * cw) + 2, y + j * (sz + 4) + 2, 3, sz, AMB
            SetAlpha 1
        End If
    Next
    If rdU(sel) <> "" AndAlso wn = 1 AndAlso typ >= Len(s) Then Say LX + LW - 12 - CInt(Len(rdU(sel)) * 7.8) - 62, 507, "unclear: " & rdU(sel), DIM1, 13
End Sub
