' lane.bas - the timeline: the waveform of the clip (min and max per pixel column, computed once from SoundSamples),
' a row with the words the model heard (above) and a row with the prepared words, and the playhead. A running job
' shimmers across the AI row; a heard word that differs from the printed one is amber.
Import Clips
Import Film
Const COLS = 690
Dim wvLo(MAXC * COLS - 1) As Single, wvHi(MAXC * COLS - 1) As Single, wvOk(MAXC - 1) As Boolean, wvDone(MAXC - 1) As Boolean

' BuildWave computes the 690 columns of a clip once. A sound without samples (error 5) leaves a flat line.
Public Sub BuildWave(c As Integer)
    Dim s() As Single, n As Integer, k As Integer, i As Integer, i0 As Integer, i1 As Integer
    Dim lo As Single, hi As Single, v As Single, peak As Single = 0.05
    If wvDone(c) Then Exit Sub
    wvDone(c) = True
    Try
        s = SoundSamples(cSnd(c))
        n = UBound(s) + 1
    Catch e As RuntimeError
        n = 0
    End Try
    If n < COLS Then Exit Sub
    wvOk(c) = True
    For k = 0 To COLS - 1
        i0 = CInt(CDbl(k) * n / COLS): i1 = CInt(CDbl(k + 1) * n / COLS) - 1
        lo = 0: hi = 0
        For i = i0 To i1
            v = s(i)
            If v < lo Then lo = v
            If v > hi Then hi = v
        Next
        wvLo(c * COLS + k) = lo: wvHi(c * COLS + k) = hi
        If -lo > peak Then peak = -lo
        If hi > peak Then peak = hi
    Next
    For k = 0 To COLS - 1
        wvLo(c * COLS + k) = wvLo(c * COLS + k) / peak
        wvHi(c * COLS + k) = wvHi(c * COLS + k) / peak
    Next
End Sub

' Level is the loudness of the clip around time pt (0 to 1), read from the stored waveform, so it needs no audio output.
Public Function Level(c As Integer, pt As Double) As Double
    Dim i As Integer, i0 As Integer, n As Integer, sum As Double, k As Integer
    If Not wvOk(c) OrElse cDur(c) <= 0 Then Return 0
    i0 = CInt(pt / cDur(c) * COLS)
    For i = i0 - 4 To i0 + 4
        If i >= 0 AndAlso i < COLS Then
            k = c * COLS + i
            sum = sum + (wvHi(k) - wvLo(k)) / 2
            n = n + 1
        End If
    Next
    If n = 0 Then Return 0
    Return Clamp01(sum / n * 1.8)
End Function

Sub Block(x0 As Double, x1 As Double, y As Integer, col As Integer, a As Double, txt As String, ink As Integer)
    Dim w As Double = Max(2, x1 - x0 - 1)
    SetAlpha a
    Rect x0, y, w, 20, col
    SetAlpha 1
    If w >= Len(txt) * 8.4 + 6 Then
        TextSize 14
        DrawText x0 + 3, y + 3, txt, ink
    End If
End Sub

' DrawLane paints the timeline for card c at playhead pt. t is the demo clock (for the shimmer).
Public Sub DrawLane(c As Integer, pt As Double, t As Double)
    Dim k As Double, i As Integer, x As Double, s As Integer, px As Double, cur As Integer, col As Integer, a As Double
    Dim dur As Double = cDur(c), cy As Integer = LNY + 93, hh As Double, gx As Double
    If dur <= 0 Then dur = 6
    k = LW / dur
    SetAlpha 1
    Rect FX, LNY, FW, LNH, &H080B16
    SetAlpha 0.5
    Rect FX, LNY, FW, LNH, colM(c), False
    SetAlpha 1
    ' ruler
    px = LX0 + Min(dur, pt) * k
    TextSize 14
    For s = 0 To CInt(dur - 0.3)
        SetAlpha 0.5
        Rect LX0 + s * k, LNY + 18, 1, LNH - 24, &H1A2240
        SetAlpha 1
        If px < LX0 + s * k - 6 OrElse px > LX0 + s * k + 30 Then DrawText LX0 + s * k + 3, LNY + 3, Str(s) & "s", &H7A86B0
    Next
    DrawText FX + 8, LNY + 22, "AI", &HC8D2F0
    DrawText FX + 8, LNY + 46, "TXT", &H7A86B0
    ' waveform
    BuildWave c
    px = LX0 + Min(dur, pt) * k
    For i = 0 To COLS - 1
        x = LX0 + i
        If x < px Then col = colA(c): a = 0.9 Else col = colM(c): a = 0.6
        SetAlpha a
        If wvOk(c) Then
            hh = wvHi(c * COLS + i): gx = wvLo(c * COLS + i)
            Line x, cy - hh * 22 - 1, x, cy - gx * 22 + 1, col
        End If
    Next
    SetAlpha 0.35
    Rect LX0, cy, LW, 1, colM(c)
    SetAlpha 1
    ' prepared words (row 2)
    cur = WordAt(c, pt)
    If c <> YOU Then
        For i = 0 To cN(c) - 1
            If i = cur AndAlso pt <= wE(c * MAXW + i) + 0.15 Then
                Block LX0 + wS(c * MAXW + i) * k, LX0 + wE(c * MAXW + i) * k, LNY + 44, colA(c), 1, wTxt(c * MAXW + i), &H05070C
            ElseIf pt >= wE(c * MAXW + i) Then
                Block LX0 + wS(c * MAXW + i) * k, LX0 + wE(c * MAXW + i) * k, LNY + 44, colA(c), 0.6, wTxt(c * MAXW + i), &H05070C
            Else
                Block LX0 + wS(c * MAXW + i) * k, LX0 + wE(c * MAXW + i) * k, LNY + 44, colM(c), 0.6, wTxt(c * MAXW + i), &HD0D8F0
            End If
        Next
    End If
    ' AI words (row 1)
    If aState(c) = 3 Then
        For i = 0 To aN(c) - 1
            If aBad(c * MAXW + i) AndAlso c <> YOU Then col = &HFFBE46 Else col = &HDCE6FF
            If pt >= aSt(c * MAXW + i) Then a = 0.85 Else a = 0.45
            Block LX0 + aSt(c * MAXW + i) * k, LX0 + aEn(c * MAXW + i) * k, LNY + 20, col, a, aTxt(c * MAXW + i), &H05070C
        Next
    ElseIf aState(c) = 2 Then
        gx = LX0 + ((t * 0.6) - Int(t * 0.6)) * (LW + 100) - 100
        For i = 0 To 9
            x = gx + i * 10
            If x >= LX0 AndAlso x + 10 <= LX0 + LW Then
                SetAlpha 0.05 + 0.03 * Sin(i * 0.31)
                Rect x, LNY + 20, 10, 20, &HFFFFFF
            End If
        Next
        SetAlpha 0.6
        DrawText LX0 + 6, LNY + 23, "transcribing ...", &HC8D2F0
        SetAlpha 1
    ElseIf aState(c) = 1 Then
        SetAlpha 0.6
        DrawText LX0 + 6, LNY + 23, "waiting in the queue ...", &H7A86B0
        SetAlpha 1
    End If
    ' playhead
    px = LX0 + Min(dur, pt) * k
    SetAlpha 0.16
    Rect px - 3, LNY + 14, 7, LNH - 18, colA(c)
    SetAlpha 0.95
    Rect px, LNY + 14, 2, LNH - 18, &HFFFFFF
    Triangle px - 5, LNY + 6, px + 7, LNY + 6, px + 1, LNY + 15, &HFFFFFF
    SetAlpha 1
End Sub
