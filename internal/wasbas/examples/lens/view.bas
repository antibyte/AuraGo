' view.bas - the lens: the picture fitted into a dark glass frame (one scale for both directions, never stretched), a scan
' beam and a faint grid while a job runs or a result comes in, the text boxes, the outlines that draw themselves in with a
' soft fill, the name tags that slide in, the scene caption and the READ panel with the text typed out letter by letter.
Import Store
Import Ui
Import Work
Import Reader
Import Fx
Dim tgX(MAXO - 1) As Integer, tgY(MAXO - 1) As Integer, tgW(MAXO - 1) As Integer, tgOK(MAXO - 1) As Boolean
Dim tgLab(MAXO - 1) As String, dtX(MAXO - 1) As Integer, dtY(MAXO - 1) As Integer
Public Const MAXTAG = 6

' FitShown fits the picture on show into the lens.
Public Sub FitShown()
    Dim h As Integer = ShownImage()
    If h = 0 Then
        gx = PBX: gy = PBY: gw = PBW: gh = PBH: gs = 1
        Exit Sub
    End If
    If sel = CAMS Then Fit ImageWidth(h), ImageHeight(h), PBX, PBY, PBW, PBH Else Fit pW(sel), pH(sel), PBX, PBY, PBW, PBH
End Sub

' Relayout places the name tags of the visible objects: each one at the top left of its box, moved down until it
' covers no earlier tag. A tag that finds no place stays out (the object keeps its outline and its list row).
Sub PlaceTag(i As Integer, k As Integer)
    Dim x As Integer, y As Integer, tries As Integer, ok As Boolean, j As Integer
    x = Clampi(CInt(gx + oX(k) * gs), PBX + 2, PBX + PBW - tgW(i) - 2)
    y = CInt(gy + oY(k) * gs) - 26
    If y < PBY + 4 Then y = CInt(gy + oY(k) * gs) + 3
    Do
        ok = True
        For j = 0 To i - 1
            If tgOK(j) Then
                If x < tgX(j) + tgW(j) + 2 AndAlso x + tgW(i) + 2 > tgX(j) AndAlso y < tgY(j) + 24 AndAlso y + 24 > tgY(j) Then ok = False
            End If
        Next
        If ok Then Exit Do
        y = y + 25
        tries = tries + 1
    Loop While tries < 12 AndAlso y + 24 < PBY + PBH - 2
    tgX(i) = x: tgY(i) = y: tgOK(i) = ok
End Sub

' NudgeDot moves a numbered dot down until it keeps a clear gap to every name tag.
Sub NudgeDot(i As Integer, nv As Integer)
    Dim j As Integer, n As Integer, hit As Boolean
    Do
        hit = False
        For j = 0 To nv - 1
            If tgOK(j) AndAlso dtX(i) + 16 > tgX(j) AndAlso dtX(i) - 16 < tgX(j) + tgW(j) AndAlso dtY(i) + 16 > tgY(j) AndAlso dtY(i) - 16 < tgY(j) + 24 Then hit = True
        Next
        If Not hit Then Exit Do
        dtY(i) = dtY(i) + 8
        n = n + 1
    Loop While n < 14 AndAlso dtY(i) < PBY + PBH - 12
End Sub

' Relayout places the name tags: at most MAXTAG of the best visible objects and the picked one, each at the top left of
' its box, moved down until it covers no earlier tag. Every other object gets a numbered dot (dtX, dtY) instead.
Public Sub Relayout()
    Dim i As Integer, k As Integer, nv As Integer
    FitShown
    nv = NVis(sel)
    For i = 0 To nv - 1
        k = sel * MAXO + i
        dtX(i) = Clampi(CInt(gx + oX(k) * gs) + 10, PBX + 10, PBX + PBW - 10)
        dtY(i) = Clampi(CInt(gy + oY(k) * gs) + 10, PBY + 10, PBY + PBH - 10)
        tgOK(i) = False
        tgLab(i) = (i + 1) & " " & oName(k)
        If oCol(k) <> "" AndAlso Len(tgLab(i)) + Len(oCol(k)) + 3 <= 24 Then tgLab(i) = tgLab(i) & " " & dot & " " & oCol(k)
        tgW(i) = CInt(Len(tgLab(i)) * 9) + 18
        If i < MAXTAG OrElse i = selObj Then PlaceTag i, k
    Next
    For i = 0 To nv - 1
        If Not tgOK(i) Then NudgeDot i, nv
    Next
    dirty = False
End Sub

' Restart starts the entrance of the picture's results: the scan, the typing and the objects one after another.
Public Sub Restart(quick As Boolean)
    Dim i As Integer
    t0 = tt
    If quick Then t0 = tt - 0.7
    For i = 0 To MAXO - 1
        oAt(i) = t0 + 0.9 + 0.26 * i
    Next
End Sub

Sub DrawTextBoxes()
    Dim i As Integer, k As Integer, a As Double, age As Double, x As Integer, y As Integer, w As Integer, h As Integer, typ As Integer, act As Boolean
    If Not lyT Then Exit Sub
    typ = Typed()
    For i = 0 To tCnt(sel) - 1
        k = sel * MAXT + i
        If tUn(k) AndAlso tt > t0 + 0.8 Then
            age = tt - (t0 + 0.8)
            a = EaseOut(age / 0.3)
            x = CInt(gx + tX(k) * gs) - 3: y = CInt(gy + tY(k) * gs) - 3
            w = CInt(tW(k) * gs) + 6: h = CInt(tH(k) * gs) + 6
            SetAlpha a * 0.5
            Rect x, y, w, h, DIM1, False
            SetAlpha 1
        ElseIf Not tUn(k) AndAlso typ > tOff(k) Then
            age = tt - (t0 + 0.5 + tOff(k) / CPS)
            a = EaseOut(age / 0.3)
            act = (i = tCnt(sel) - 1 OrElse typ <= tOff(k + 1)) AndAlso typ < Len(rd(sel))
            x = CInt(gx + tX(k) * gs) - 3: y = CInt(gy + tY(k) * gs) - 3
            w = CInt(tW(k) * gs) + 6: h = CInt(tH(k) * gs) + 6
            SetAlpha a * 0.15
            Rect x, y, w, h, AMB
            If act Then
                SetAlpha 0.1 + 0.08 * Sin(tt * 9)
                Rect x, y, w, h, &HFFFFFF
            End If
            LineWidth 2
            SetAlpha a
            Rect x, y, w, h, AMB, False
            LineWidth 1
            SetAlpha a
            Circle x + 1, y + 1, 9, AMB
            TextSize 14
            DrawText x - 3, y - 6, "" & (i + 1), &H1A1204
            SetAlpha 1
        End If
    Next
End Sub

Sub DrawOutline(k As Integer, prog As Double, col As Integer, fillA As Double, a As Double, lw As Double, glow As Boolean)
    Dim n As Integer = oPn(k), i As Integer, j As Integer, e As Integer, x As Integer, y As Integer
    If n < 3 Then
        x = CInt(gx + oX(k) * gs): y = CInt(gy + oY(k) * gs)
        SetAlpha fillA
        Rect x, y, CInt(oW(k) * gs), CInt(oH(k) * gs), col
        LineWidth lw
        SetAlpha a * prog
        Rect x, y, CInt(oW(k) * gs), CInt(oH(k) * gs), col, False
        LineWidth 1
        SetAlpha 1
        Exit Sub
    End If
    If fillA > 0.004 Then
        Dim p(n - 1) As Vec2
        For i = 0 To n - 1
            p(i) = Vec2(gx + opX(k * MAXPT + i) * gs, gy + opY(k * MAXPT + i) * gs)
        Next
        SetAlpha fillA
        FillPolygon p, col
    End If
    e = CInt(prog * n)
    If glow Then
        SetBlend 1
        LineWidth lw + 5
        SetAlpha a * 0.2
        For i = 0 To e - 1
            j = (i + 1) Mod n
            Line gx + opX(k * MAXPT + i) * gs, gy + opY(k * MAXPT + i) * gs, gx + opX(k * MAXPT + j) * gs, gy + opY(k * MAXPT + j) * gs, col
        Next
        SetBlend 0
    End If
    LineWidth lw
    SetAlpha a
    For i = 0 To e - 1
        j = (i + 1) Mod n
        Line gx + opX(k * MAXPT + i) * gs, gy + opY(k * MAXPT + i) * gs, gx + opX(k * MAXPT + j) * gs, gy + opY(k * MAXPT + j) * gs, col
    Next
    If prog < 1 Then
        i = Min(e, n - 1)
        Circle gx + opX(k * MAXPT + i) * gs, gy + opY(k * MAXPT + i) * gs, 4, &HFFFFFF
    End If
    LineWidth 1
    SetAlpha 1
End Sub

Sub DrawTag(i As Integer, k As Integer, age As Double, dm As Double, picked As Boolean)
    Dim ta As Double = Clamp01((age - 0.45) / 0.35), x As Integer, col As Integer = hue(i Mod 12)
    If ta <= 0 OrElse Not tgOK(i) Then Exit Sub
    x = tgX(i) - CInt((1 - EaseOut(ta)) * 26)
    SetAlpha 0.93 * ta * dm
    Rect x, tgY(i), tgW(i), 24, &H070A14
    SetAlpha ta * dm
    Rect x, tgY(i), 4, 24, col
    If picked Then Rect x, tgY(i), tgW(i), 24, col, False
    TextSize 15
    DrawText x + 9, tgY(i) + 3, tgLab(i), INK
    Meter x + 9, tgY(i) + 19, tgW(i) - 18, 3, oSc(k) / 100, col
    SetAlpha 1
End Sub

Sub DrawDot(i As Integer, age As Double)
    Dim a As Double = Clamp01((age - 0.45) / 0.35), dm As Double = 1
    If a <= 0 Then Exit Sub
    If selObj >= 0 AndAlso i <> selObj Then dm = 0.45
    SetAlpha a * dm
    Circle dtX(i), dtY(i), 10, &H070A14
    Circle dtX(i), dtY(i), 9, hue(i Mod 12)
    TextSize 14
    DrawText dtX(i) - Len("" & (i + 1)) * 4, dtY(i) - 8, "" & (i + 1), &H0A0A14
    SetAlpha 1
End Sub

Sub DrawObjects()
    Dim nv As Integer = NVis(sel), i As Integer, k As Integer, age As Double, prog As Double, fillA As Double, dm As Double, lw As Double
    Dim pk As Boolean
    If Not lyO OrElse nv = 0 Then Exit Sub
    For i = nv - 1 To 0 Step -1
        k = sel * MAXO + i
        age = tt - oAt(i)
        If age > 0 Then
            prog = Smooth(age / 0.8)
            fillA = 0.17 * Clamp01((age - 0.35) / 0.5)
            dm = 1: lw = 2: pk = False
            If selObj >= 0 Then
                If i = selObj Then
                    pk = True
                    fillA = 0.2 + 0.1 * Sin(tt * 5)
                    lw = 3.2 + 0.8 * Sin(tt * 5)
                Else
                    dm = 0.32
                    fillA = fillA * 0.4
                End If
            End If
            DrawOutline k, prog, hue(i Mod 12), fillA, dm, lw, pk
        End If
    Next
    For i = nv - 1 To 0 Step -1
        If i <> selObj Then DrawTag i, sel * MAXO + i, tt - oAt(i), IIfD(selObj >= 0, 0.4, 1), False
    Next
    For i = nv - 1 To 0 Step -1
        If Not tgOK(i) Then DrawDot i, tt - oAt(i)
    Next
    If selObj >= 0 AndAlso selObj < nv Then DrawTag selObj, sel * MAXO + selObj, tt - oAt(selObj), 1, True
End Sub

Function IIfD(c As Boolean, a As Double, b As Double) As Double
    If c Then Return a
    Return b
End Function

' SourceText says where the results on show come from.
Function SourceText() As String
    Dim live As Boolean, prep As Boolean
    If sel = CAMS Then
        If Not snapOn Then Return "LIVE VIEW"
        If srcO(CAMS) + srcT(CAMS) + srcS(CAMS) = 0 Then Return "SNAPSHOT"
    End If
    If (lyO AndAlso srcO(sel) = 1) OrElse (lyT AndAlso srcT(sel) = 1) OrElse (lyS AndAlso srcS(sel) = 1) Then live = True
    If (lyO AndAlso srcO(sel) = 0) OrElse (lyT AndAlso srcT(sel) = 0) OrElse (lyS AndAlso srcS(sel) = 0) Then prep = True
    If sel = CAMS Then prep = False
    If live AndAlso prep Then Return "LIVE + PREPARED"
    If live Then Return "LIVE " & CInt(liveMs(sel) / 100) / 10 & " s"
    Return "PREPARED"
End Function

' DrawLens paints the whole lens: frame, picture, scan, text boxes, outlines, tags and the chips on the glass.
Public Sub DrawLens()
    Dim h As Integer = ShownImage(), fade As Double = Smooth((tt - pickT) / 0.45), busy As Double, frac As Double, intro As Double, x As Integer
    If dirty OrElse sel = CAMS Then Relayout
    BackGlow
    RFill LX, LY, LW, LH, 16, &H070A14
    If h <> 0 Then
        SetAlpha fade
        DrawImage h, gx, gy, gw, gh
        SetAlpha 1
        If NVis(sel) > 0 AndAlso lyO OrElse (tCnt(sel) > 0 AndAlso lyT) Then
            SetAlpha 0.2 + IIfD(selObj >= 0, 0.14, 0)
            Rect gx, gy, gw, gh, &H02030A
            SetAlpha 1
        End If
    Else
        Say LX + 150, LY + 160, "No picture yet", DIM1, 20
        Say LX + 150, LY + 190, "Press SPACE for a snapshot", DIM1, 16
    End If
    If running = sel Then
        busy = 1
        frac = 0.5 + 0.5 * Sin(tt * 2.2 - 1.57)
    Else
        intro = 1 - Clamp01((tt - t0 - 0.9) / 0.4)
        If tt - t0 < 1 Then frac = Smooth(tt - t0)
        busy = intro
        If tt - t0 < 0 Then busy = 0
    End If
    Scan busy * fade, frac
    DrawTextBoxes
    DrawObjects
    Glass LX, LY, LW, LH, 16, AC, 1 + IIfD(running = sel, 0.7 * Sin(tt * 6), 0)
    Corners LX + 7, LY + 7, LW - 14, LH - 14, 22, AC, 0.55 + IIfD(running = sel, 0.35 * Sin(tt * 6), 0)
    SetAlpha 0.035
    Triangle gx, gy, gx + gw * 0.5, gy, gx, gy + gh * 0.4, &HFFFFFF
    SetAlpha 1
    If running = sel Then
        x = Chip(LX + 18, LY + LH - 36, "LOOKING " & Left("...", 1 + CInt(tt * 3) Mod 3) & " " & PartsText(lyO, lyT, lyS), AC, &H08303C, 14)
    End If
    If lyO AndAlso NVis(sel) > 0 Then Chip LX + 24, LY - 6, "WHAT THE MODEL THINKS", AMB, &H1A1204, 14
    x = CInt(Len(SourceText()) * 8.4) + 14
    Chip LX + LW - 18 - x, LY + 16, SourceText(), DIM1, &H0C1024, 14
End Sub

