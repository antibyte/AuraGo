' scene.bas - the subject Hall of Mirrors shows without a camera: a drifting plasma room, a chrome ball
' that bobs over a soft shadow, and a silhouette that walks through. Subject(fr) writes one 320 x 240 frame
' into src. The plasma is computed on a 160 x 120 grid from a sine table, the ball is baked once, and the
' walker is stamped from capsules, so a whole frame stays cheap.
Public Const SW = 320
Public Const SH = 240
Public Const PI2 = 6.283185307179586
Public Dim src(SH - 1, SW - 1) As Integer
Public Dim sn(1023) As Integer
Public Dim bsz As Integer = 2
Public Dim pstep As Integer = 1
Const BR = 54
Const BD = 112
Const GROUND = 218
Dim pal(7679) As Integer
Dim bIdx(BD - 1, BD - 1) As Integer
Dim bLit(BD - 1, BD - 1) As Integer
Dim bPal(4111) As Integer
Dim bCov(BD - 1, BD - 1) As Integer
Public Dim ballX As Double = 160, ballY As Double = 104
Dim sil As Integer = RGB(16, 10, 34)
Dim silFar As Integer = RGB(40, 26, 72)

Function Cl(v As Double) As Integer
    If v < 0 Then Return 0
    If v > 255 Then Return 255
    Return CInt(v)
End Function

' Mix moves colour p towards colour q by a / 256.
Public Function Mix(p As Integer, q As Integer, a As Integer) As Integer
    Dim ia As Integer = 256 - a
    Dim r As Integer = (((p \ 65536) And 255) * ia + ((q \ 65536) And 255) * a) \ 256
    Dim g As Integer = (((p \ 256) And 255) * ia + ((q \ 256) And 255) * a) \ 256
    Dim b As Integer = ((p And 255) * ia + (q And 255) * a) \ 256
    Return r * 65536 + g * 256 + b
End Function

' Ang is atan2(y, x) in 0 .. 2 pi.
Function Ang(y As Double, x As Double) As Double
    Dim a As Double
    If x = 0 Then
        If y < 0 Then Return PI2 * 0.75
        Return PI2 / 4
    End If
    a = Atn(y / x)
    If x < 0 Then a = a + PI2 / 2
    If a < 0 Then a = a + PI2
    Return a
End Function

' BakeBall tiles the mirror ball once: 22 x 11 flat facets with dark grout. Every pixel keeps a palette index (the
' facet's colour, which cycles in DrawBall) and a light level; the facets that face the lamp are white.
Sub BakeBall()
    Dim i As Integer, j As Integer, ti As Integer, tj As Integer, h As Integer
    Dim dx As Double, dy As Double, d As Double, nx As Double, ny As Double, nz As Double, u As Double
    Dim lon As Double, lat As Double, tu As Double, tv As Double, g As Double, f As Double
    Dim lc As Double, tc As Double, dt As Double, dp As Double, lit As Double
    For j = 0 To BD - 1
        For i = 0 To BD - 1
            dx = i - 55.5: dy = j - 55.5
            d = Sqr(dx * dx + dy * dy)
            u = BR + 0.5 - d
            If u < 0 Then u = 0
            If u > 1 Then u = 1
            bCov(j, i) = CInt(u * 255)
            If d <= BR + 1 Then
                nx = dx / BR: ny = -dy / BR
                nz = Sqr(Max(0.0, 1 - nx * nx - ny * ny))
                lon = Ang(nx, nz)
                lat = Atn(ny / Sqr(Max(0.0001, 1 - ny * ny)))
                tu = lon * 22 / PI2: tv = (lat + PI2 / 4) * 11 / (PI2 / 2)
                ti = CInt(Int(tu)): tj = CInt(Int(tv))
                h = (ti * 83 + tj * 151 + ti * tj * 29) And 255
                bIdx(j, i) = (h * 197 + 53) And 255
                lc = (ti + 0.5) * PI2 / 22: tc = (tj + 0.5) * (PI2 / 2) / 11 - PI2 / 4
                dt = Cos(tc) * Sin(lc) * -0.42 + Sin(tc) * 0.55 + Cos(tc) * Cos(lc) * 0.72
                dp = nx * -0.42 + ny * 0.55 + nz * 0.72
                If dt < 0 Then dt = 0
                If dp < 0 Then dp = 0
                lit = 0.3 + 0.7 * (0.75 * dt + 0.25 * dp)
                f = (1 - nz) * (1 - nz)
                lit = lit * (1 - 0.55 * f)
                g = Min(Min(tu - Int(tu), 1 - (tu - Int(tu))), Min(tv - Int(tv), 1 - (tv - Int(tv)))) / 0.1
                If g > 1 Then g = 1
                lit = lit * (0.1 + 0.9 * g)
                If dt > 0.955 Then bIdx(j, i) = 256: lit = 0.75 + 0.25 * g
                bLit(j, i) = Min(15, CInt(lit * 15.99))
            End If
        Next
    Next
End Sub

Public Sub SceneInit()
    Dim i As Integer, band As Integer
    Dim t As Double, k As Double
    For i = 0 To 1023
        sn(i) = CInt(Sin(i * PI2 / 1024) * 1024)
    Next
    For band = 0 To 29
        k = 1 - band * 0.021
        For i = 0 To 255
            t = i / 256
            pal(band * 256 + i) = Cl((0.5 + 0.5 * Cos(PI2 * t)) * 255 * k) * 65536 + Cl((0.4 + 0.45 * Cos(PI2 * (t + 0.2))) * 255 * k) * 256 + Cl((0.6 + 0.4 * Cos(PI2 * (t + 0.55))) * 255 * k)
        Next
    Next
    BakeBall
    For band = 0 To 15
        For i = 0 To 255
            bPal(band * 256 + i) = Mix(0, pal(512 + i), 24 + band * 15)
        Next
        bPal(4096 + band) = Mix(0, &HFFFFFF, 40 + band * 14)
    Next
End Sub

' Backdrop fills src with a plasma of four sine waves, brightest at the top and darkest at the floor. It is
' computed once per bsz x bsz block (2 normally, 8 in the cheap headless mode).
Sub Backdrop(t As Integer)
    Dim cx As Integer, cy As Integer, a As Integer, d2 As Integer, band As Integer, c As Integer
    Dim px As Integer, py As Integer, i As Integer, j As Integer
    For cy = 0 To SH \ bsz - 1
        py = cy * bsz
        band = py \ 8
        For cx = 0 To SW \ bsz - 1
            px = cx * bsz
            a = sn((px * 5 \ 2 + t * 3) And 1023) + sn((py * 4 - t * 2) And 1023) + sn(((px + py) * 2 + t * 2) And 1023)
            d2 = (px - 160) * (px - 160) + (py - 120) * (py - 120)
            a = a + sn((d2 \ 20 + t * 5) And 1023)
            c = pal(band * 256 + (((a + 4096) \ 32 + t) And 255))
            For j = 0 To bsz - 1 Step pstep
                For i = 0 To bsz - 1 Step pstep
                    src(py + j, px + i) = c
                Next
            Next
        Next
    Next
End Sub

' Shadow darkens an ellipse around cx, cy (radii rx, ry) by up to s / 256.
Sub Shadow(cx As Integer, cy As Integer, rx As Integer, ry As Integer, s As Integer)
    Dim x As Integer, y As Integer, a As Integer, q As Integer
    For y = (Max(0, cy - ry) \ pstep) * pstep To Min(SH - 1, cy + ry) Step pstep
        For x = (Max(0, cx - rx) \ pstep) * pstep To Min(SW - 1, cx + rx) Step pstep
            q = ((x - cx) * 256 \ rx) * ((x - cx) * 256 \ rx) \ 256 + ((y - cy) * 256 \ ry) * ((y - cy) * 256 \ ry) \ 256
            If q < 256 Then
                a = (256 - q) * s \ 256
                src(y, x) = Mix(src(y, x), 0, a)
            End If
        Next
    Next
End Sub

Sub DrawBall(t As Integer)
    Dim i As Integer, j As Integer, x As Integer, y As Integer, a As Integer, c As Integer
    Dim x0 As Integer = ((CInt(ballX) - 56) \ pstep) * pstep, y0 As Integer = ((CInt(ballY) - 56) \ pstep) * pstep
    For j = 0 To BD - 1 Step pstep
        y = y0 + j
        If y >= 0 And y < SH Then
            For i = 0 To BD - 1 Step pstep
                x = x0 + i
                a = bCov(j, i)
                If a > 0 And x >= 0 And x < SW Then
                    If bIdx(j, i) = 256 Then c = bPal(4096 + bLit(j, i)) Else c = bPal(bLit(j, i) * 256 + ((bIdx(j, i) + t * 3) And 255))
                    If a = 255 Then src(y, x) = c Else src(y, x) = Mix(src(y, x), c, a)
                End If
            Next
        End If
    Next
    ' A four-point glint breathes on the highlight.
    Dim g As Integer = 150 + sn((t * 17) And 1023) \ 8
    Dim gx As Integer = CInt(ballX) - 23, gy As Integer = CInt(ballY) - 30
    For i = -14 To 14
        a = g - Abs(i) * (g \ 15)
        If a > 0 Then
            src(gy, gx + i) = Mix(src(gy, gx + i), &HFFFFFF, a)
            If gy + i >= 0 Then src(gy + i, gx) = Mix(src(gy + i, gx), &HFFFFFF, a)
        End If
    Next
End Sub

' Limb stamps a capsule from x1, y1 to x2, y2 of radius r in colour col with a one pixel soft edge.
Sub Limb(x1 As Double, y1 As Double, x2 As Double, y2 As Double, r As Double, col As Integer)
    Dim x As Integer, y As Integer, a As Double
    Dim vx As Double = x2 - x1, vy As Double = y2 - y1
    Dim inv As Double = 1 / (vx * vx + vy * vy + 0.0001), rr As Double = (r + 0.5) * (r + 0.5)
    Dim t As Double, ex As Double, ey As Double, d2 As Double
    For y = (Max(0, CInt(Min(y1, y2) - r) - 1) \ pstep) * pstep To Min(SH - 1, CInt(Max(y1, y2) + r) + 1) Step pstep
        For x = (Max(0, CInt(Min(x1, x2) - r) - 1) \ pstep) * pstep To Min(SW - 1, CInt(Max(x1, x2) + r) + 1) Step pstep
            t = ((x - x1) * vx + (y - y1) * vy) * inv
            If t < 0 Then t = 0
            If t > 1 Then t = 1
            ex = x - (x1 + t * vx): ey = y - (y1 + t * vy)
            d2 = ex * ex + ey * ey
            If d2 < rr Then
                a = r + 0.5 - Sqr(d2)
                If a > 1 Then a = 1
                src(y, x) = Mix(src(y, x), col, CInt(a * 246))
            End If
        Next
    Next
End Sub

' Walker draws a silhouette that crosses the room and wraps around; the far arm and leg are a shade lighter.
Sub Walker(fr As Integer)
    Dim ph As Double = fr * 0.3
    Dim hx As Double = ((fr * 3) \ 2 + 130) Mod 420 - 50
    Dim hy As Double = GROUND - 49 + Abs(Sin(ph)) * 2.5
    Dim sx As Double = hx + 4, sy As Double = hy - 36
    Dim s As Integer, side As Double, th As Double, kx As Double, ky As Double, al As Double
    Dim col As Integer
    Shadow CInt(hx), GROUND + 1, 30, 5, 150
    For s = 0 To 1
        If s = 0 Then
            side = -1: col = silFar
        Else
            side = 1: col = sil
        End If
        th = 0.55 * Sin(ph) * side
        kx = hx + 25 * Sin(th): ky = hy + 25 * Cos(th)
        al = th - 0.55 * (0.5 + 0.5 * Sin(ph * side - 1))
        Limb hx, hy, kx, ky, 5.6, col
        Limb kx, ky, kx + 25 * Sin(al), ky + 25 * Cos(al), 4.4, col
        th = -0.5 * Sin(ph) * side
        kx = sx + 18 * Sin(th): ky = sy + 18 * Cos(th)
        al = th + 0.3 + 0.2 * Sin(ph * side)
        If s = 1 Then
            Limb hx, hy, sx, sy, 8, sil
            Limb sx + 3, sy - 14, sx + 4, sy - 15, 9.5, sil
        End If
        Limb sx, sy, kx, ky, 4, col
        Limb kx, ky, kx + 17 * Sin(al), ky + 17 * Cos(al), 3.4, col
    Next
End Sub

Public Sub Subject(fr As Integer)
    Dim sq As Double = 1 - 0.18 * Sin(fr * 0.045)
    Backdrop fr
    ballX = 160 + 76 * Sin(fr * 0.021)
    ballY = 104 + 12 * Sin(fr * 0.045)
    Shadow CInt(ballX), GROUND + 6, CInt(46 * sq), 8, 190
    DrawBall fr
    Walker fr
End Sub
