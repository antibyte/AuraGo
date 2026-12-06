' render.bas - front-to-back column renderer with y-buffer, fog, sky and water shimmer
Import terrain
Import colours
Import mips
Import trig

Const MAXSTEPS = 255
Const MAXDIST = 450
Const FOGSTART = 90
Const VSCALE = 40
Const FOGR = 184
Const FOGG = 208
Const FOGB = 230
Const FIXED = MIPFIX

' The picture is either 320 x 200 (drawn at scale 2) or 640 x 400 (scale 1).
Public Dim view As Integer
Public Dim viewScale As Integer = 2
Public Dim resW As Integer = 320
Public Dim resH As Integer = 200
Dim viewLo As Integer
Dim viewHi As Integer
Dim rs As Integer = 1
Dim yBuf(639) As Integer
Dim skyRow(399) As Integer
Dim skyR(399) As Integer
Dim skyG(399) As Integer
Dim skyB(399) As Integer
Dim shim(31) As Integer
Dim stepCount As Integer
Dim stZ(255) As Double
Dim stInv(255) As Double
Dim stFog(255) As Integer
Dim stLvl(255) As Integer
Dim stQ(255) As Integer
Dim gS(4) As Integer
Dim gLvl(4) As Integer
Dim gHi(4) As Integer
Dim stShim(255) As Integer
Dim stBlend(255) As Integer

' InitRender makes the pictures and the shimmer table.
Public Sub InitRender()
    Dim i As Integer
    viewLo = CreateImage(320, 200)
    viewHi = CreateImage(640, 400)
    SetResolution 0
    For i = 0 To 31
        shim(i) = Abs(i - 16) - 8
    Next
    For i = 0 To 4
        gS(i) = 1
        gLvl(i) = i
    Next
    gS(1) = 2
    gS(2) = 4
    gS(3) = 8
    gS(4) = 16
    gHi(0) = 20
    gHi(1) = 48
    gHi(2) = 104
    gHi(3) = 216
    gHi(4) = MAXDIST
End Sub

' BuildSteps lays out the depth steps for this frame. Five groups with spacing
' 1, 2, 4, 8 and 16 cells, each on the mip level of its spacing. The steps sit
' on multiples of the spacing in world distance (travel + z), so in straight
' flight every step samples the same world points each frame and the shading
' terraces stay on the land. The fog comes from each step's real z.
Sub BuildSteps(travel As Double)
    Dim g, i, m As Integer
    Dim z, s, f As Double
    z = 1
    i = 0
    For g = 0 To 4
        s = gS(g)
        m = CInt(Int((travel + z) / s))
        If m * s < travel + z Then m += 1
        z = m * s - travel
        Do While z < gHi(g) And i < MAXSTEPS
            stZ(i) = z
            stInv(i) = VSCALE / z
            stLvl(i) = gLvl(g)
            stQ(i) = gS(g)
            stBlend(i) = 0
            If g < 4 And z > gHi(g) * 0.85 Then stBlend(i) = CInt(64 * (z - gHi(g) * 0.85) / (gHi(g) * 0.15))
            stShim(i) = Max(0, CInt(16 - z * 0.16))
            f = (z - FOGSTART) / (MAXDIST * 0.92 - FOGSTART)
            If f < 0 Then f = 0
            If f > 1 Then f = 1
            stFog(i) = CInt(Int(256 * f * (2 - f)))
            z += s
            i += 1
        Loop
    Next
    stepCount = i
End Sub

' SetResolution(0) selects 320 x 200 at scale 2, SetResolution(1) 640 x 400 at scale 1.
Public Sub SetResolution(mode As Integer)
    If mode = 0 Then
        view = viewLo
        resW = 320
        resH = 200
        viewScale = 2
        rs = 1
    Else
        view = viewHi
        resW = 640
        resH = 400
        viewScale = 1
        rs = 2
    End If
End Sub

' SkyShade is the gradient: haze at the horizon, deep blue overhead.
Function SkyShade(t As Double, chan As Integer) As Integer
    Dim k As Double = t * (2 - t)
    If chan = 0 Then Return CInt(Int(FOGR + (34 - FOGR) * k))
    If chan = 1 Then Return CInt(Int(FOGG + (84 - FOGG) * k))
    Return CInt(Int(FOGB + (172 - FOGB) * k))
End Function

Sub MakeSkyRows(hor As Double)
    Dim y As Integer
    Dim t As Double
    For y = 0 To resH - 1
        t = (hor - y) / (150 * rs)
        If t < 0 Then t = 0
        If t > 1 Then t = 1
        skyR(y) = SkyShade(t, 0)
        skyG(y) = SkyShade(t, 1)
        skyB(y) = SkyShade(t, 2)
        skyRow(y) = RGB(skyR(y), skyG(y), skyB(y))
    Next
End Sub

' SkyColumn fills one column from y = 0 up to (not including) ytop, with a sun
' glow around screen point (sx, sy) when the column is near it.
Sub SkyColumn(c As Integer, ytop As Integer, sx As Integer, sy As Integer, sunOn As Boolean)
    Dim y, dx, d2, g As Integer
    Dim col As Integer
    If sunOn And Abs(c - sx) < 50 * rs Then
        dx = (c - sx) * (c - sx)
        For y = 0 To ytop - 1
            d2 = (dx + (y - sy) * (y - sy)) \ (rs * rs)
            If d2 < 2500 Then
                If d2 < 36 Then
                    col = RGB(255, 252, 232)
                Else
                    g = 2500 - d2
                    g = g * g \ 40000
                    col = RGB(Min(255, skyR(y) + g), Min(255, skyG(y) + g * 7 \ 8), Min(255, skyB(y) + g * 5 \ 8))
                End If
                SetPixel view, c, y, col
            Else
                SetPixel view, c, y, skyRow(y)
            End If
        Next
    Else
        For y = 0 To ytop - 1
            SetPixel view, c, y, skyRow(y)
        Next
    End If
End Sub

Function Clamp01(t As Double) As Double
    If t < 0 Then Return 0
    If t > 1 Then Return 1
    Return t
End Function

' DrawView renders one frame: camera (cx, cy) on the wrapping map, height cz,
' heading ang in radians, horizon row hor0 (a Double, in 320 x 200 rows) and a
' frame counter for the shimmer. Every pixel is written exactly once. Every
' sample is bilinear (6-bit fractions) on the mip level of its depth step; near
' the end of a group it fades into the next level (trilinear).
Public Sub DrawView(cx As Double, cy As Double, cz As Double, ang As Double, hor0 As Double, travel As Double, frame As Integer)
    Dim fx, fy, z, inv, sunF, sunR, cz16, hor As Double
    Dim k, c, y, idx, hh16, yt, col, r, g, b, fog, px, py, dx, dy, ph, sx, sy As Integer
    Dim ix, iy, jx, jy, fxq, fyq, w0, w1, w2, w3, c0, c1, c2, c3 As Integer
    Dim lv, bt, q, off, dm, mask, dI, dF, bias, sh As Integer
    Dim sunOn As Boolean
    fx = Sine(ang)
    fy = Cosine(ang)
    hor = hor0 * rs
    cz16 = cz * 16
    sunF = SUNX * fx + SUNY * fy
    sunR = SUNX * fy - SUNY * fx
    sunOn = sunF > 0.25
    sx = 0
    sy = 0
    If sunOn Then
        sx = CInt(resW / 2 + resW / 2 * sunR / sunF)
        sy = CInt(hor - 48 * rs / sunF)
    End If
    MakeSkyRows hor
    BuildSteps travel
    For c = 0 To resW - 1
        yBuf(c) = resH
    Next
    For k = 0 To stepCount - 1
        z = stZ(k)
        inv = stInv(k) * rs / 16
        fog = stFog(k)
        sh = stShim(k)
        lv = stLvl(k)
        bt = stBlend(k)
        off = mipOff(lv)
        q = stQ(k)
        dm = 256 \ q
        mask = dm - 1
        dI = FIXED * q
        dF = dI \ 64
        bias = FIXED * (q - 1) \ 2
        px = CInt((cx + 1024 + z * (fx - fy)) * FIXED) - bias
        py = CInt((cy + 1024 + z * (fy + fx)) * FIXED) - bias
        dx = CInt(z * fy * 2 * FIXED / resW)
        dy = CInt(-z * fx * 2 * FIXED / resW)
        For c = 0 To resW - 1
            ix = (px \ dI) And mask
            jx = (ix + 1) And mask
            iy = py \ dI
            jy = off + ((iy + 1) And mask) * dm
            iy = off + (iy And mask) * dm
            fxq = (px \ dF) And 63
            fyq = (py \ dF) And 63
            w3 = fxq * fyq
            w2 = fyq * 64 - w3
            w1 = fxq * 64 - w3
            w0 = 4096 - (fxq + fyq) * 64 + w3
            idx = ix + iy
            c1 = jx + iy
            c2 = ix + jy
            c3 = jx + jy
            hh16 = (hgt(idx) * w0 + hgt(c1) * w1 + hgt(c2) * w2 + hgt(c3) * w3) \ 256
            If bt > 0 Then hh16 += (MipH(px + bias, py + bias, lv + 1) - hh16) * bt \ 64
            yt = CInt(hor + (cz16 - hh16) * inv)
            If yt < yBuf(c) Then
                c0 = cmap(idx)
                c1 = cmap(c1)
                c2 = cmap(c2)
                c3 = cmap(c3)
                r = ((c0 \ 65536) * w0 + (c1 \ 65536) * w1 + (c2 \ 65536) * w2 + (c3 \ 65536) * w3) \ 4096
                g = (((c0 \ 256) And 255) * w0 + ((c1 \ 256) And 255) * w1 + ((c2 \ 256) And 255) * w2 + ((c3 \ 256) And 255) * w3) \ 4096
                b = ((c0 And 255) * w0 + (c1 And 255) * w1 + (c2 And 255) * w2 + (c3 And 255) * w3) \ 4096
                If bt > 0 Then
                    c0 = MipColour()
                    r += ((c0 \ 65536) - r) * bt \ 64
                    g += (((c0 \ 256) And 255) - g) * bt \ 64
                    b += ((c0 And 255) - b) * bt \ 64
                End If
                If sh > 0 And hh16 = WATERLEVEL * 16 Then
                    ph = shim((((ix + ((iy - off) \ dm) * 2) * q) \ 4 + frame \ 3) And 31) * sh \ 16
                    r = Clamp255(r + ph)
                    g = Clamp255(g + ph)
                    b = Clamp255(b + ph * 3 \ 2)
                End If
                If fog > 0 Then
                    r = r + (FOGR - r) * fog \ 256
                    g = g + (FOGG - g) * fog \ 256
                    b = b + (FOGB - b) * fog \ 256
                End If
                col = RGB(r, g, b)
                If yt < 0 Then yt = 0
                For y = yt To yBuf(c) - 1
                    SetPixel view, c, y, col
                Next
                yBuf(c) = yt
            End If
            px += dx
            py += dy
        Next
    Next
    For c = 0 To resW - 1
        SkyColumn c, yBuf(c), sx, sy, sunOn
    Next
End Sub
