' fx.bas - the six effects of Hall of Mirrors. Every effect reads src (320 x 240, from the camera or the
' scene) and writes dst, except the hex mosaic, which draws filled hexagons straight onto the screen.
' The loops use integer maths and lookup tables only; the fold tables mirror any index back into the picture.
Import Scene
Public Dim dst(,) As Integer
Public Dim ew As Integer = SW, eh As Integer = SH, kk As Integer = 1
Public Const HCOLS = 26
Public Const HROWS = 22
Dim lum(,) As Integer
Dim hist(,) As Integer
Dim histRows As Integer
Dim aT(,) As Integer, rT(,) As Integer
Dim polarRows As Integer
Dim iron(255) As Integer
Dim neonPal(2047) As Integer
Dim foldX(1535) As Integer, foldY(1535) As Integer
Dim rowDx(SH - 1) As Integer, colDy(SW - 1) As Integer, ageRow(SH - 1) As Integer
Dim head As Integer, stored As Integer
Dim hexCol(HROWS * HCOLS - 1) As Integer
Dim hcx(5) As Double, hcy(5) As Double
Dim hp(5) As Vec2
Dim tox() As Integer = {0, -4, 4, 0, 0}
Dim toy() As Integer = {0, 0, 0, -4, 4}

Sub BuildIron()
    Dim i As Integer, k As Integer
    Dim st() As Integer = {0, 70, 118, 165, 212, 255}
    Dim cr() As Integer = {0, 70, 200, 252, 255, 255}
    Dim cg() As Integer = {0, 0, 24, 92, 204, 255}
    Dim cb() As Integer = {10, 140, 100, 12, 36, 232}
    Dim f As Double
    For i = 0 To 255
        k = 0
        Do While k < 4 And i > st(k + 1)
            k = k + 1
        Loop
        f = (i - st(k)) / (st(k + 1) - st(k))
        iron(i) = CInt(cr(k) + (cr(k + 1) - cr(k)) * f) * 65536 + CInt(cg(k) + (cg(k + 1) - cg(k)) * f) * 256 + CInt(cb(k) + (cb(k + 1) - cb(k)) * f)
    Next
End Sub

' BuildNeon makes eight tints from cyan (vertical edges) to magenta (horizontal edges) at 256 strengths.
Sub BuildNeon()
    Dim w As Integer, e As Integer, r As Double, g As Double, b As Double, v As Double, hot As Double
    For w = 0 To 7
        For e = 0 To 255
            v = (e / 255) ^ 0.62
            hot = (e - 180) / 75
            If hot < 0 Then hot = 0
            r = (30 + 225 * w / 7) * v + 255 * hot * 0.7
            g = (240 - 200 * w / 7) * v + 255 * hot * 0.7
            b = (255 - 45 * w / 7) * v + 255 * hot * 0.7
            neonPal(w * 256 + e) = Min(255, CInt(r)) * 65536 + Min(255, CInt(g)) * 256 + Min(255, CInt(b))
        Next
    Next
End Sub

' SetRes sets the working size of the effects: k = 1 is 320 x 240, k = 2 is 160 x 120 (the scaled DrawImage hides it).
Public Sub SetRes(k As Integer)
    kk = k: ew = SW \ k: eh = SH \ k
    ReDim dst(eh - 1, ew - 1)
    ReDim lum(eh - 1, ew - 1)
    histRows = 0: stored = 0: polarRows = 0
End Sub

Public Sub FxInit()
    Dim i As Integer, m As Integer
    For i = 0 To 1535
        m = Abs(i - 512) Mod 640
        If m >= 320 Then m = 639 - m
        foldX(i) = m
        m = Abs(i - 512) Mod 480
        If m >= 240 Then m = 479 - m
        foldY(i) = m
    Next
    For i = 0 To 5
        hcx(i) = Cos(PI2 * (i * 60 + 30) / 360)
        hcy(i) = Sin(PI2 * (i * 60 + 30) / 360)
    Next
    BuildIron
    BuildNeon
End Sub

' BuildPolar tabulates the angle (4096 per turn) and the radius (quarter pixels) of every working pixel around the centre.
Sub BuildPolar()
    Dim x As Integer, y As Integer, a As Double, dx As Double, dy As Double
    ReDim aT(eh - 1, ew - 1)
    ReDim rT(eh - 1, ew - 1)
    For y = 0 To eh - 1
        dy = y * kk - 120
        For x = 0 To ew - 1
            dx = x * kk - 160
            If dx = 0 Then
                a = PI2 / 4
                If dy < 0 Then a = PI2 * 0.75
            Else
                a = Atn(dy / dx)
                If dx < 0 Then a = a + PI2 / 2
                If a < 0 Then a = a + PI2
            End If
            aT(y, x) = CInt(a * 4096 / PI2) And 4095
            rT(y, x) = CInt(Sqr(dx * dx + dy * dy) * 4)
        Next
    Next
    polarRows = eh
End Sub

' Kaleido folds the angle into eight mirrored wedges around the centre, so the picture behind them turns and breathes.
Public Sub Kaleido(ft As Integer)
    Dim x As Integer, y As Integer, f As Integer, t As Integer, idx As Integer, u As Integer, v As Integer
    Dim zf As Integer = CInt((1.3 + 0.3 * Sin(ft * 0.021)) * 256)
    Dim rot As Integer = ft * 9
    Dim ox As Integer = 512 + CInt(ballX + 14 * Sin(ft * 0.031)), oy As Integer = 512 + CInt(ballY + 10 * Cos(ft * 0.027))
    If polarRows <> eh Then BuildPolar
    For y = 0 To eh - 1
        For x = 0 To ew - 1
            f = aT(y, x) And 1023
            If f >= 512 Then f = 1023 - f
            idx = ((f + rot) \ 4) And 1023
            t = rT(y, x) * zf \ 256
            u = (t * sn((idx + 256) And 1023)) \ 4096 + ox
            v = (t * sn(idx)) \ 4096 + oy
            dst(y, x) = src((foldY(v) \ pstep) * pstep, (foldX(u) \ pstep) * pstep)
        Next
    Next
End Sub

' Thermal turns the brightness of every pixel into a heat colour.
Public Sub Thermal()
    Dim x As Integer, y As Integer, p As Integer, l As Integer
    For y = 0 To eh - 1
        For x = 0 To ew - 1
            p = src(y * kk, x * kk)
            l = (((p \ 65536) And 255) * 77 + ((p \ 256) And 255) * 150 + (p And 255) * 29) \ 200
            If l > 255 Then l = 255
            dst(y, x) = iron(l)
        Next
    Next
End Sub

' Funhouse shifts rows sideways and columns up and down by sine waves that breathe over time.
Public Sub Funhouse(ft As Integer)
    Dim x As Integer, y As Integer
    Dim amp As Double = 8 + 7 * Sin(ft * 0.04)
    For y = 0 To eh - 1
        rowDx(y) = CInt(amp * Sin(y * kk * 0.045 + ft * 0.09) + 0.4 * amp * Sin(y * kk * 0.11 - ft * 0.05)) + 512
    Next
    For x = 0 To ew - 1
        colDy(x) = CInt(amp * 0.8 * Sin(x * kk * 0.037 - ft * 0.07)) + 512
    Next
    For y = 0 To eh - 1
        For x = 0 To ew - 1
            dst(y, x) = src((foldY(y * kk + colDy(x)) \ pstep) * pstep, (foldX(x * kk + rowDx(y)) \ pstep) * pstep)
        Next
    Next
End Sub

' Slit takes every row from another one of the last 24 frames; the age follows a wave, so time shears.
Public Sub Slit(ft As Integer)
    Dim x As Integer, y As Integer, rb As Integer, ra As Integer, age As Integer
    If histRows <> eh Then
        ReDim hist(24 * eh - 1, ew - 1)
        histRows = eh: stored = 0
    End If
    head = (head + 1) Mod 24
    If stored < 24 Then stored = stored + 1
    For y = 0 To eh - 1
        age = CInt(11.5 + 11.5 * Sin(y * kk * 0.03 + ft * 0.05))
        If age > stored - 1 Then age = stored - 1
        ageRow(y) = ((head - age + 24) Mod 24) * eh + y
    Next
    For y = 0 To eh - 1
        rb = head * eh + y: ra = ageRow(y)
        For x = 0 To ew - 1
            hist(rb, x) = src(y * kk, x * kk)
            dst(y, x) = hist(ra, x)
        Next
    Next
End Sub

' Neon draws the edges of the picture as glowing lines on black: cyan for vertical edges, magenta for horizontal ones.
Public Sub Neon()
    Dim x As Integer, y As Integer, p As Integer, gx As Integer, gy As Integer, m As Integer, w As Integer
    For y = 0 To eh - 1
        For x = 0 To ew - 1
            p = src(y * kk, x * kk)
            lum(y, x) = (((p \ 65536) And 255) * 77 + ((p \ 256) And 255) * 150 + (p And 255) * 29) \ 256
        Next
    Next
    For y = 0 To eh - 1
        dst(y, 0) = 0: dst(y, ew - 1) = 0
    Next
    For x = 0 To ew - 1
        dst(0, x) = 0: dst(eh - 1, x) = 0
    Next
    For y = 1 To eh - 2
        For x = 1 To ew - 2
            gx = Abs(lum(y, x + 1) - lum(y, x - 1)): gy = Abs(lum(y + 1, x) - lum(y - 1, x))
            m = (gx + gy) * 6 - 36
            If m < 0 Then m = 0
            If m > 255 Then m = 255
            w = gy * 7 \ (gx + gy + 1)
            dst(y, x) = neonPal(w * 256 + m)
        Next
    Next
End Sub

' Tile averages five source pixels around a hexagon centre into hexCol and returns the lit colour.
Function Tile(k As Integer, cx As Integer, cy As Integer, lift As Integer) As Integer
    Dim r As Integer, g As Integer, b As Integer, p As Integer, i As Integer
    For i = 0 To 4
        p = src(Min(SH - 1, Max(0, cy + toy(i))), Min(SW - 1, Max(0, cx + tox(i))))
        r = r + ((p \ 65536) And 255): g = g + ((p \ 256) And 255): b = b + (p And 255)
    Next
    p = Min(255, (r \ 5) * lift \ 256) * 65536 + Min(255, (g \ 5) * lift \ 256) * 256 + Min(255, (b \ 5) * lift \ 256)
    hexCol(k) = p
    Return p
End Function

Sub Hexagon(x As Double, y As Double, rad As Double, col As Integer)
    Dim i As Integer
    For i = 0 To 5
        hp(i) = Vec2(x + rad * hcx(i), y + rad * hcy(i))
    Next
    FillPolygon hp, col
End Sub

' Hex lays about 560 gems over the picture, each coloured from the source, with a wave of light across them.
Public Sub Hex(ft As Integer)
    Dim r As Integer, c As Integer, k As Integer, lift As Integer, cx As Integer, cy As Integer, n As Integer
    Dim col As Integer
    Dim sx As Double, sy As Double
    For r = 0 To HROWS - 1
        n = HCOLS
        If (r And 1) <> 0 Then n = HCOLS - 1
        cy = 8 + CInt(r * 10.5)
        For c = 0 To n - 1
            cx = 7 + CInt(c * 12.124) + (r And 1) * 6
            k = r * HCOLS + c
            lift = 236 + CInt(34 * Sin((cx + cy) * 0.035 - ft * 0.1))
            col = Tile(k, cx, cy, lift)
            sx = 40 + cx * 1.75: sy = 40 + cy * 1.75
            Hexagon sx, sy, 11.4, col
            Hexagon sx - 1, sy - 1.5, 6.8, Mix(col, &HFFFFFF, 58)
        Next
    Next
End Sub

' HexAt returns the colour of the tile near source pixel cx, cy (for the photo of a mosaic).
Public Function HexAt(cx As Integer, cy As Integer) As Integer
    Dim r As Integer = Min(HROWS - 1, Max(0, CInt((cy - 8) / 10.5)))
    Dim c As Integer = Min(HCOLS - 1, Max(0, CInt((cx - 7 - (r And 1) * 6) / 12.124)))
    Return hexCol(r * HCOLS + c)
End Function
