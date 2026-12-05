' render.bas - front-to-back column renderer with y-buffer, fog, sky and water shimmer
Import terrain
Import colours
Import trig

Const NEARZ = 120
Const MAXSTEPS = 255
Const MAXDIST = 450
Const FOGSTART = 90
Const VSCALE = 40
Const FOGR = 184
Const FOGG = 208
Const FOGB = 230
Const FIXED = 1024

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
Dim nearCount As Integer
Dim shim(31) As Integer
Dim stepCount As Integer
Dim stZ(255) As Double
Dim stInv(255) As Double
Dim stFog(255) As Integer

' InitRender makes the picture and precomputes the depth steps: their spacing
' grows with distance (coarser far away) and the fog fades to full at MAXDIST.
Public Sub InitRender()
    Dim i As Integer
    Dim z, f As Double
    viewLo = CreateImage(320, 200)
    viewHi = CreateImage(640, 400)
    SetResolution 0
    For i = 0 To 31
        shim(i) = Abs(i - 16) - 8
    Next
    z = 1
    i = 0
    Do While z < MAXDIST And i < MAXSTEPS
        stZ(i) = z
        stInv(i) = VSCALE / z
        If z < NEARZ Then nearCount = i + 1
        f = (z - FOGSTART) / (MAXDIST * 0.92 - FOGSTART)
        If f < 0 Then f = 0
        If f > 1 Then f = 1
        stFog(i) = CInt(Int(256 * f * (2 - f)))
        z = z + 0.7 + z * 0.027
        i += 1
    Loop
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

Sub MakeSkyRows(hor As Integer)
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
                    g = (2500 - d2) * (2500 - d2) \ 40000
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
' heading ang in radians, horizon row hor (in 320 x 200 rows) and a frame
' counter for the shimmer. Every pixel is written exactly once. Samples closer
' than NEARZ use bilinear height and colour (5-bit fractions); farther ones
' take the nearest cell.
Public Sub DrawView(cx As Double, cy As Double, cz As Double, ang As Double, hor0 As Integer, frame As Integer)
    Dim fx, fy, z, inv, sunF, sunR, cz16 As Double
    Dim k, c, y, idx, hh16, yt, col, r, g, b, fog, px, py, dx, dy, ph, sx, sy, hor As Integer
    Dim ix, iy, jx, jy, fxq, fyq, w0, w1, w2, w3, c0, c1, c2, c3 As Integer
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
    For c = 0 To resW - 1
        yBuf(c) = resH
    Next
    For k = 0 To stepCount - 1
        z = stZ(k)
        inv = stInv(k) * rs / 16
        fog = stFog(k)
        px = CInt((cx + 1024 + z * (fx - fy)) * FIXED)
        py = CInt((cy + 1024 + z * (fy + fx)) * FIXED)
        dx = CInt(z * fy * 2 * FIXED / resW)
        dy = CInt(-z * fx * 2 * FIXED / resW)
        For c = 0 To resW - 1
            ix = (px \ FIXED) And 255
            iy = ((py \ FIXED) And 255) * 256
            idx = ix + iy
            If k < nearCount Then
                jx = (ix + 1) And 255
                jy = (iy + 256) And 65535
                fxq = (px And 1023) \ 32
                fyq = (py And 1023) \ 32
                w3 = fxq * fyq
                w2 = (32 - fxq) * fyq
                w1 = fxq * (32 - fyq)
                w0 = (32 - fxq) * (32 - fyq)
                hh16 = (hgt(idx) * w0 + hgt(jx + iy) * w1 + hgt(ix + jy) * w2 + hgt(jx + jy) * w3) \ 64
            Else
                hh16 = hgt(idx) * 16
            End If
            yt = hor + CInt((cz16 - hh16) * inv)
            If yt < yBuf(c) Then
                If k < nearCount Then
                    c0 = cmap(idx)
                    c1 = cmap(jx + iy)
                    c2 = cmap(ix + jy)
                    c3 = cmap(jx + jy)
                    r = ((c0 \ 65536) * w0 + (c1 \ 65536) * w1 + (c2 \ 65536) * w2 + (c3 \ 65536) * w3) \ 1024
                    g = (((c0 \ 256) And 255) * w0 + ((c1 \ 256) And 255) * w1 + ((c2 \ 256) And 255) * w2 + ((c3 \ 256) And 255) * w3) \ 1024
                    b = ((c0 And 255) * w0 + (c1 And 255) * w1 + (c2 And 255) * w2 + (c3 And 255) * w3) \ 1024
                Else
                    col = cmap(idx)
                    r = col \ 65536
                    g = (col \ 256) And 255
                    b = col And 255
                End If
                If hh16 = WATERLEVEL * 16 Then
                    ph = shim((ix * 3 + (iy \ 256) * 5 + frame \ 2) And 31)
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
