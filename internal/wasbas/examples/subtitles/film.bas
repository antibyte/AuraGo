' film.bas - the film panel: one colour world and one scenery motif per language (aurora, mountains and moon, petals,
' abyss, tuscan hills, ripples, gas lamps in snow, voice rings), parallax light dots, a vignette, and the karaoke
' subtitles: the page that is sounding, the word that glows with a small bump, past words bright, coming words dim.
Import Clips
Const PI = 3.14159265
Const CW = 15.6
Const LIMIT = 42
Dim pgOf(MAXW) As Integer, lnOf(MAXW) As Integer, colOf(MAXW) As Integer, lnLen(2 * MAXW + 1) As Integer, nPages As Integer

' Layout breaks the words of a card into pages of two lines (at most 42 letters a line, only at word borders).
Public Sub Layout(c As Integer)
    Dim i As Integer, n As Integer = DN(c), ln As Integer, col As Integer, l As Integer
    nPages = 0
    For i = 0 To 2 * MAXW
        lnLen(i) = 0
    Next
    For i = 0 To n - 1
        l = Len(DT(c, i))
        If col > 0 AndAlso col + 1 + l > LIMIT Then
            ln = ln + 1: col = 0
            If ln = 2 Then
                ln = 0
                nPages = nPages + 1
            End If
        End If
        If col > 0 Then col = col + 1
        pgOf(i) = nPages: lnOf(i) = ln: colOf(i) = col
        col = col + l
        lnLen(nPages * 2 + ln) = col
    Next
End Sub

Sub Dots(c As Integer, t As Double)
    Dim layer As Integer, i As Integer, x As Double, y As Double
    For layer = 0 To 2
        For i = 0 To 13
            x = FX + (Hsh(i, layer, 1) * 97 + Hsh(i, layer, 2) * 3 + CInt(t * (6 + layer * 10))) Mod FW
            y = FY + 14 + Hsh(i, layer, 3) * (FH - 28) \ 255
            SetAlpha 0.16 + 0.12 * layer + 0.1 * Sin(t * 1.7 + i + layer)
            Circle x, y, 0.9 + layer * 0.7, colA(c)
        Next
    Next
    SetAlpha 1
End Sub

Sub Glow(x As Double, y As Double, r As Double, col As Integer, a As Double)
    Dim k As Integer
    SetBlend 1
    For k = 1 To 24
        SetAlpha a * 0.5 * (1 + (24 - k) / 9)
        Circle x, y, r * k / 24, col
    Next
    SetBlend 0
    SetAlpha 1
End Sub

' Ridge draws a layer of hills as columns that drift slowly; layer 0 is the far one.
Sub Ridge(c As Integer, k As Integer, t As Double, base As Double, amp As Double, col As Integer)
    Dim x As Integer, h As Double, p As Double
    SetAlpha 1
    For x = 0 To FW - 1 Step 4
        p = (x + t * (3 + k * 4)) * 0.009 * (k + 1) + k * 1.7
        h = base + amp * Sin(p) + amp * 0.45 * Sin(p * 2.3 + 1)
        Rect FX + x, FY + FH - h, 4, h, col
    Next
End Sub

Sub Aurora(c As Integer, t As Double)
    Dim r As Integer, x As Integer, y As Double, h As Double, cols(2) As Integer, l As Integer, f As Double
    cols(0) = colA(c): cols(1) = RGB(60, 200, 215): cols(2) = RGB(150, 120, 255)
    SetBlend 1
    For r = 0 To 2
        For x = 0 To FW - 1 Step 6
            y = FY + 50 + r * 30 + 26 * Sin(x * 0.011 + t * (0.45 + r * 0.17) + r * 2.1) + 14 * Sin(x * 0.027 - t * 0.6 + r)
            h = (48 + 20 * Sin(x * 0.02 + t * 0.8 + r * 1.3)) * (0.8 + 0.7 * vox)
            SetAlpha 0.018 + 0.016 * vox
            For l = 0 To 4
                f = 1 - l * 0.2
                Rect FX + x, CInt(y + h * (1 - f) / 2), 6, CInt(h * f), cols(r)
            Next
        Next
    Next
    SetBlend 0
    SetAlpha 1
End Sub

Sub Mountains(c As Integer, t As Double)
    Glow FX + 575, FY + 82, 90 + 45 * vox, colA(c), 0.012 * (1 + 2.5 * vox)
    SetAlpha 1
    Circle FX + 575, FY + 82, 21, RGB(236, 230, 255)
    Circle FX + 567, FY + 76, 4, RGB(205, 198, 235)
    Circle FX + 583, FY + 89, 3, RGB(205, 198, 235)
    Ridge c, 0, t, 70, 22, RGB(56, 42, 128)
    Ridge c, 1, t, 48, 20, RGB(36, 26, 92)
    Ridge c, 2, t, 28, 14, RGB(20, 14, 58)
End Sub

Sub Petals(c As Integer, t As Double)
    Dim i As Integer, x As Double, y As Double, r As Double
    Glow FX + 560, FY + 70, 150, colM(c), 0.012 * (1 + 2 * vox)
    For i = 0 To 31
        x = FX + Hsh(i, 1, 4) * FW \ 255 + 22 * Sin(t * 0.5 + i)
        y = FY + FH + 20 - CInt(Hsh(i, 0, 6) * 7 + t * (14 + Hsh(i, 3, 6) \ 12)) Mod (FH + 40)
        r = (5 + Hsh(i, 2, 4) \ 14) * (1 + 0.3 * vox)
        SetAlpha 0.1 + 0.1 * vox
        Circle x, y, r, colA(c)
        SetAlpha 0.3
        Circle x, y, r, colA(c), False
    Next
    SetAlpha 1
End Sub

Sub Abyss(c As Integer, t As Double)
    Dim s As Integer, x0 As Double, x1 As Double, i As Integer, x As Double, y As Double
    SetBlend 1
    For s = 0 To 4
        x0 = FX + 70 + s * 150 + 34 * Sin(t * 0.3 + s)
        x1 = x0 + 150 + 40 * Sin(t * 0.2 + s * 2)
        SetAlpha 0.04 + 0.07 * vox
        Triangle x0, FY, x0 + 46, FY, x1, FY + FH, colA(c)
        Triangle x0, FY, x1, FY + FH, x1 - 70, FY + FH, colA(c)
    Next
    SetBlend 0
    For i = 0 To 25
        x = FX + Hsh(i, 5, 2) * FW \ 255 + 12 * Sin(t * 0.9 + i)
        y = FY + FH + 10 - CInt(Hsh(i, 6, 2) * 5 + t * (22 + Hsh(i, 7, 2) \ 9)) Mod (FH + 20)
        SetAlpha 0.4
        Circle x, y, 2 + Hsh(i, 8, 2) \ 60, colA(c), False
    Next
    SetAlpha 1
End Sub

Sub Tuscany(c As Integer, t As Double)
    Dim i As Integer, x As Double, y As Double
    Glow FX + 470, FY + 150 + 4 * Sin(t * 0.4), 150 + 60 * vox, colA(c), 0.01 * (1 + vox)
    SetAlpha 1
    Circle FX + 470, FY + 150 + 4 * Sin(t * 0.4), 40, RGB(255, 214, 150)
    Ridge c, 0, t, 78, 18, RGB(120, 50, 22)
    Ridge c, 1, t, 52, 16, RGB(82, 32, 14)
    Ridge c, 2, t, 30, 12, RGB(46, 18, 8)
    For i = 0 To 19
        x = FX + Hsh(i, 2, 9) * FW \ 255 + 10 * Sin(t * 0.7 + i)
        y = FY + FH - 30 - CInt(Hsh(i, 4, 9) * 3 + t * (16 + Hsh(i, 5, 9) \ 10)) Mod 200
        SetAlpha 0.7
        Circle x, y, 1.4, RGB(255, 190, 110)
    Next
    SetAlpha 1
End Sub

Sub Ripples(c As Integer, t As Double)
    Dim i As Integer, p As Double, rx As Double
    Glow FX + 370, FY + 138, 260, colM(c), 0.006
    SetAlpha 0.12
    Rect FX, FY + 140, FW, FH - 140, colM(c)
    For i = 0 To 6
        p = t * 0.22 + i * 0.143 - Int(t * 0.22 + i * 0.143)
        rx = (14 + p * 190) * (1 + 0.3 * vox)
        SetAlpha 0.8 * (1 - p) * (0.55 + 0.9 * vox)
        Ellipse FX + 90 + Hsh(i, 3, 3) * 560 \ 255, FY + 160 + Hsh(i, 4, 3) * 70 \ 255, rx, rx * 0.26, colA(c), False
        SetAlpha 0.4 * (1 - p) * (0.55 + 0.9 * vox)
        Ellipse FX + 90 + Hsh(i, 3, 3) * 560 \ 255, FY + 160 + Hsh(i, 4, 3) * 70 \ 255, rx * 0.8, rx * 0.2, colA(c), False
    Next
    SetAlpha 1
End Sub

Sub Lamps(c As Integer, t As Double)
    Dim i As Integer, x As Double, y As Double, f As Double
    For i = 0 To 4
        x = FX + 70 + i * 150
        f = 1 + 0.12 * Sin(t * 3 + i * 2) + 0.08 * Sin(t * 7.3 + i) + 0.4 * vox
        Glow x, FY + 120, 72 * f, colA(c), 0.016
        SetAlpha 1
        Rect x - 2, FY + 126, 4, FH - 126, RGB(30, 22, 10)
        Circle x, FY + 120, 4, RGB(255, 240, 190)
    Next
    For i = 0 To 49
        x = FX + Hsh(i, 1, 7) * FW \ 255 + 16 * Sin(t * 0.7 + i)
        y = FY + CInt(Hsh(i, 2, 7) * FH \ 255 + t * (18 + Hsh(i, 3, 7) \ 12)) Mod FH
        SetAlpha 0.4 + Hsh(i, 4, 7) / 600
        Circle x, y, 1 + Hsh(i, 5, 7) \ 90, RGB(240, 244, 255)
    Next
    SetAlpha 1
End Sub

Sub Rings(c As Integer, t As Double)
    Dim i As Integer, p As Double
    Glow FX + FW / 2, FY + 120, 120 + 50 * vox, colM(c), 0.012 * (1 + 2 * vox)
    For i = 0 To 4
        p = t * 0.3 + i * 0.2 - Int(t * 0.3 + i * 0.2)
        SetAlpha 0 + (0.35 + 0.6 * vox) * (1 - p)
        Circle FX + FW / 2, FY + 120, (20 + p * 190) * (1 + 0.25 * vox), colA(c), False
    Next
    SetAlpha 1
End Sub

' DrawBackdrop paints the film of a card: colour, motif, dots, vignette and the dark foot for the subtitles.
Public Sub DrawBackdrop(c As Integer, t As Double)
    Dim k As Integer
    SetAlpha 1
    Rect FX, FY, FW, FH, colD(c)
    SetAlpha 0.05
    For k = 1 To 14
        Rect FX, FY + FH - FH * k / 14, FW, FH * k / 14, colM(c)
    Next
    SetAlpha 1
    Select Case c
        Case 0: Aurora c, t
        Case 1: Mountains c, t
        Case 2: Petals c, t
        Case 3: Abyss c, t
        Case 4: Tuscany c, t
        Case 5: Ripples c, t
        Case 6: Lamps c, t
        Case Else: Rings c, t
    End Select
    Dots c, t
    SetAlpha 0.07
    For k = 0 To 9
        Rect FX, FY, FW, (10 - k) * 3, &H000000
        Rect FX, FY, (10 - k) * 5, FH, &H000000
        Rect FX + FW - (10 - k) * 5, FY, (10 - k) * 5, FH, &H000000
    Next
    SetAlpha 0.06
    For k = 1 To 12
        Rect FX, FY + FH - k * 10, FW, k * 10, &H000000
    Next
    SetAlpha 1
End Sub

' WordAt returns the index of the last word that has started at time t, or -1.
Public Function WordAt(c As Integer, t As Double) As Integer
    Dim i As Integer, r As Integer = -1
    For i = 0 To DN(c) - 1
        If DS(c, i) <= t Then r = i Else Exit For
    Next
    Return r
End Function

' DrawSubs writes the page that is sounding at time pt. The page fades in shortly before its first word.
Public Sub DrawSubs(c As Integer, pt As Double)
    Dim n As Integer = DN(c), i As Integer, cur As Integer, pg As Integer, first As Integer, pa As Double, swT As Double, s2 As Double
    Dim x As Double, y As Double, l As Integer, lit As Double, g As Double, bump As Double, age As Double, sz As Integer, lines As Integer, k As Integer
    If n = 0 Then Exit Sub
    swT = DS(c, 0) - 0.3
    For i = 1 To n - 1
        If pgOf(i) <> pgOf(i - 1) Then
            s2 = Max(DS(c, i) - 0.3, DF(c, i - 1))
            If s2 <= pt Then pg = pgOf(i): first = i: swT = s2
        End If
    Next
    pa = Smooth((pt - swT) / 0.18)
    cur = WordAt(c, pt)
    If lnLen(pg * 2 + 1) > 0 Then lines = 2 Else lines = 1
    For i = first To n - 1
        If pgOf(i) <> pg Then Exit For
        l = Len(DT(c, i))
        x = FX + (FW - lnLen(pg * 2 + lnOf(i)) * CW) / 2 + colOf(i) * CW
        y = FY + FH - 86 + lnOf(i) * 36 + (2 - lines) * 18
        lit = Smooth((pt - DS(c, i)) / 0.1)
        TextSize 26
        If i <> cur Then
            SetAlpha 0.5 * pa
            DrawText x + 1, y + 2, DT(c, i), &H000000
            SetAlpha 0.4 * pa * (1 - lit)
            DrawText x, y, DT(c, i), &HEEF2FA
            SetAlpha 0.93 * pa * lit
            DrawText x, y, DT(c, i), &HFFFFFF
        Else
            age = pt - DS(c, i)
            g = Clamp01(1 - (pt - DF(c, i)) / 0.25)
            bump = 0
            If age < 0.22 Then bump = Sin(age / 0.22 * PI)
            SetBlend 1
            SetAlpha 0.035 * g * pa
            For k = 0 To 9
                Ellipse x + l * CW / 2, y + 13, l * CW / 2 + 28 - k * 2.4, 27 - k * 1.9, colA(c)
            Next
            SetBlend 0
            sz = 26 + CInt(3 * bump)
            TextSize sz
            SetAlpha 0.5 * pa
            DrawText x + l * CW / 2 - l * sz * 0.3 + 1, y + 13 - sz / 2 - 3 * bump + 2, DT(c, i), &H000000
            SetAlpha 0.3 * g * pa
            DrawText x + l * CW / 2 - l * sz * 0.3 - 1, y + 13 - sz / 2 - 3 * bump - 1, DT(c, i), colA(c)
            DrawText x + l * CW / 2 - l * sz * 0.3 + 1, y + 13 - sz / 2 - 3 * bump + 1, DT(c, i), colA(c)
            SetAlpha pa
            DrawText x + l * CW / 2 - l * sz * 0.3, y + 13 - sz / 2 - 3 * bump, DT(c, i), &HFFFFFF
        End If
    Next
    SetAlpha 1
End Sub
