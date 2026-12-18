' shade.bas - the pure pixel shader of Ray Cores: one primary ray, two reflection bounces, soft shadows, sky and fog
' Shade only reads the scene below and returns the colour, so Parallel For can run it on any core.
' aa x aa rays per pixel (supersampling) make the frame as heavy as a real renderer's.
Public Const RC_W = 320
Public Const RC_H = 180
Public Const NS = 5

' The scene: six spheres, the sun, the camera. Main writes them once per frame; the shader only reads them.
Public Dim spx(NS) As Double, spy(NS) As Double, spz(NS) As Double
Public Dim spr(NS) As Double, spr2(NS) As Double
Public Dim spcr(NS) As Double, spcg(NS) As Double, spcb(NS) As Double
Public Dim sprf(NS) As Double
Public Dim aa As Integer = 1
Public Dim lgx As Double, lgy As Double, lgz As Double
Public Dim sux As Double, suy As Double, suz As Double
Public Dim cpx As Double, cpy As Double, cpz As Double
Public Dim cfx As Double, cfy As Double, cfz As Double
Public Dim crx As Double, crz As Double
Public Dim cux As Double, cuy As Double, cuz As Double

' Lit returns how much of the sun reaches the point: 0 in the core of a shadow, 1 in the open, a soft ramp between.
Function Lit(px As Double, py As Double, pz As Double) As Double
    Dim lx As Double, ly As Double, lz As Double, ld As Double
    Dim ex As Double, ey As Double, ez As Double, t As Double, d2 As Double, m As Double
    Dim vis As Double = 1
    Dim i As Integer
    lx = lgx - px: ly = lgy - py: lz = lgz - pz
    ld = Sqr(lx * lx + ly * ly + lz * lz)
    lx = lx / ld: ly = ly / ld: lz = lz / ld
    For i = 0 To NS
        ex = spx(i) - px: ey = spy(i) - py: ez = spz(i) - pz
        t = ex * lx + ey * ly + ez * lz
        If t > 0 Then
            d2 = ex * ex + ey * ey + ez * ez - t * t
            If d2 < 4 * spr2(i) Then
                m = (Sqr(Max(d2, 0)) - spr(i) * 0.7) / (spr(i) * 0.3 + t * 0.09)
                If m < 0 Then m = 0
                If m > 1 Then m = 1
                m = m * m * (3 - 2 * m)
                If m < vis Then vis = m
            End If
        End If
    Next
    Return vis
End Function

' Trace follows one ray through the picture point (fx, fy) and returns the colour as three 10-bit channels.
Function Trace(fx As Double, fy As Double) As Integer
    Dim ox As Double, oy As Double, oz As Double
    Dim dx As Double, dy As Double, dz As Double
    Dim cr As Double, cg As Double, cb As Double
    Dim w As Double = 1
    Dim tb As Double, t As Double, bq As Double, cq As Double, disc As Double
    Dim ex As Double, ey As Double, ez As Double
    Dim px As Double, py As Double, pz As Double
    Dim nx As Double, ny As Double, nz As Double
    Dim lx As Double, ly As Double, lz As Double, ld As Double
    Dim dif As Double, vis As Double, rf As Double, fr As Double, s As Double
    Dim lr As Double, lg As Double, lb As Double, a As Double, f As Double, hl As Double
    Dim k As Integer, i As Integer, hit As Integer, ci As Integer

    ' Primary ray: a pinhole camera with a 62 degree vertical field of view.
    a = (fx - 159.5) * 0.00667: f = (89.5 - fy) * 0.00667
    dx = cfx + crx * a + cux * f
    dy = cfy + cuy * f
    dz = cfz + crz * a + cuz * f
    hl = 1 / Sqr(dx * dx + dy * dy + dz * dz)
    dx = dx * hl: dy = dy * hl: dz = dz * hl
    ox = cpx: oy = cpy: oz = cpz

    For k = 0 To 2
        tb = 1E+30: hit = -2
        For i = 0 To NS
            ex = ox - spx(i): ey = oy - spy(i): ez = oz - spz(i)
            bq = ex * dx + ey * dy + ez * dz
            cq = ex * ex + ey * ey + ez * ez - spr2(i)
            disc = bq * bq - cq
            If disc > 0 Then
                t = -bq - Sqr(disc)
                If t > 0.001 And t < tb Then tb = t: hit = i
            End If
        Next
        If dy < -0.0001 Then
            t = -oy / dy
            If t > 0.001 And t < tb Then tb = t: hit = -1
        End If

        If hit = -2 Then
            ' Sky: warm horizon, blue zenith, a soft sun glow where the light stands.
            a = Sqr(Max(dy, 0))
            If a < 0.5 Then
                f = a * 2
                lr = 1 - 0.62 * f: lg = 0.78 - 0.2 * f: lb = 0.6 + 0.32 * f
            Else
                f = (a - 0.5) * 2
                lr = 0.38 - 0.3 * f: lg = 0.58 - 0.42 * f: lb = 0.92 - 0.42 * f
            End If
            s = Max(dx * sux + dy * suy + dz * suz, 0)
            s = s * s: s = s * s: s = s * s: s = s * s
            f = s * s * 0.5
            s = s * s: s = s * s: s = s * s
            lr = lr + f * 0.55 + s * 3: lg = lg + f * 0.42 + s * 2.6: lb = lb + f * 0.25 + s * 2
            cr = cr + w * lr: cg = cg + w * lg: cb = cb + w * lb
            Exit For
        End If

        px = ox + dx * tb: py = oy + dy * tb: pz = oz + dz * tb
        If hit >= 0 Then
            nx = (px - spx(hit)) / spr(hit): ny = (py - spy(hit)) / spr(hit): nz = (pz - spz(hit)) / spr(hit)
            fr = 1 + dx * nx + dy * ny + dz * nz
            If fr < 0 Then fr = 0
            fr = fr * fr
            rf = sprf(hit) + (1 - sprf(hit)) * fr * fr * 0.7
            lr = spcr(hit): lg = spcg(hit): lb = spcb(hit)
        Else
            ny = 1: nx = 0: nz = 0: py = 0
            ci = CInt(Int(px * 0.4 + 400)) + CInt(Int(pz * 0.4 + 400))
            If (ci And 1) = 0 Then
                lr = 0.95: lg = 0.9: lb = 0.82
            Else
                lr = 0.12: lg = 0.2: lb = 0.38
            End If
            f = tb * 0.028
            If f > 1 Then f = 1
            lr = lr + (1 - lr) * f: lg = lg + (0.78 - lg) * f: lb = lb + (0.6 - lb) * f
            rf = 0.26 * (1 - f)
        End If

        lx = lgx - px: ly = lgy - py: lz = lgz - pz
        ld = 1 / Sqr(lx * lx + ly * ly + lz * lz)
        lx = lx * ld: ly = ly * ld: lz = lz * ld
        dif = nx * lx + ny * ly + nz * lz
        If dif < 0 Then dif = 0
        vis = 0
        If dif > 0 Then vis = Lit(px, py, pz)
        s = 0
        If hit >= 0 And vis > 0 Then
            hl = lx - dx: f = ly - dy: a = lz - dz
            hl = (nx * hl + ny * f + nz * a) / Sqr(hl * hl + f * f + a * a)
            If hl > 0 Then
                s = hl * hl: s = s * s: s = s * s: s = s * s: s = s * s
                s = s * 0.9 * vis
            End If
        End If
        f = 0.2 + 0.16 * ny + 0.8 * dif * vis
        lr = lr * f + s: lg = lg * f + s: lb = lb * f + s
        If k = 2 Then rf = 0
        cr = cr + w * (1 - rf) * lr: cg = cg + w * (1 - rf) * lg: cb = cb + w * (1 - rf) * lb
        If rf < 0.02 Then Exit For
        w = w * rf
        f = 2 * (dx * nx + dy * ny + dz * nz)
        dx = dx - f * nx: dy = dy - f * ny: dz = dz - f * nz
        ox = px + nx * 0.002: oy = py + ny * 0.002: oz = pz + nz * 0.002
    Next

    cr = Min(Max(cr, 0), 1): cg = Min(Max(cg, 0), 1): cb = Min(Max(cb, 0), 1)
    Return CInt(Int(cr * 1023 + 0.5)) * 1048576 + CInt(Int(cg * 1023 + 0.5)) * 1024 + CInt(Int(cb * 1023 + 0.5))
End Function

' Shade returns the colour (&HRRGGBB) of pixel (x, y) of the 320 x 180 picture: the mean of aa x aa rays.
Public Function Shade(x As Integer, y As Integer) As Integer
    Dim i As Integer, j As Integer, c As Integer
    Dim sr As Integer, sg As Integer, sb As Integer
    Dim k As Double, f As Double, ox As Double, oy As Double
    For j = 0 To aa - 1
        oy = (j + 0.5) / aa - 0.5
        For i = 0 To aa - 1
            ox = (i + 0.5) / aa - 0.5
            c = Trace(x + ox, y + oy)
            sr += c \ 1048576: sg += (c \ 1024) And 1023: sb += c And 1023
        Next
    Next
    ' The mean to 8 bits, with a little ordered dither against the banding of the sky gradient.
    k = 255 / (1023 * aa * aa)
    f = (((x * 3 + y * 5) And 7) - 3.5) * 0.12 + 0.5
    Return CInt(Int(Min(sr * k + f, 255))) * 65536 + CInt(Int(Min(sg * k + f, 255))) * 256 + CInt(Int(Min(sb * k + f, 255)))
End Function
