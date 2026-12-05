' tracer.bas - ray/sphere/floor intersection, shading, reflections (depth 2) and image rendering
Import Scene

Const TR_HZR = 0.8
Const TR_HZG = 0.86
Const TR_HZB = 0.95
Const TR_SKR = 0.16
Const TR_SKG = 0.36
Const TR_SKB = 0.82
Const TR_FAR = 60

Dim cr As Double, cg As Double, cb As Double
Dim primT As Double, primU As Double, actN As Integer
Dim act(SC_LAST) As Integer
Dim pcu(SC_LAST) As Double, pcv(SC_LAST) As Double, prho(SC_LAST) As Double
Dim pbx(SC_LAST) As Double, pby(SC_LAST) As Double, pbz(SC_LAST) As Double, pc(SC_LAST) As Double

' TrShade leaves in cr/cg/cb the colour seen along a unit ray; depth = reflections still allowed.
Sub TrShade(ox As Double, oy As Double, oz As Double, dx As Double, dy As Double, dz As Double, depth As Integer)
    Dim px, py, pz, nx, ny, nz, lx, ly, lz, d2, dist, dif, att As Double
    Dim r, g, b, br, bg, bb, refl, dn, f1, cf, fg, tt, sp, rx, ry, rz As Double
    Dim k, i, j As Integer
    Dim bx, by, bz, bd, t As Double
    tt = 1E30
    k = -2
    If depth = 2 Then
        For i = 0 To actN - 1
            j = act(i)
            If Abs(primU - pcu(j)) < prho(j) Then
                bd = pbx(j) * dx + pby(j) * dy + pbz(j) * dz
                If bd < 0 Then
                    t = bd * bd - pc(j)
                    If t > 0 Then
                        t = -bd - Sqr(t)
                        If t < tt Then tt = t: k = j
                    End If
                End If
            End If
        Next
    Else
        bx = ox: by = oy - 1: bz = oz - 6
        bd = bx * dx + by * dy + bz * dz
        t = bx * bx + by * by + bz * bz - 36
        If t < 0 Then
            bx = 1
        ElseIf bd >= 0 Then
            bx = 0
        ElseIf bd * bd > t Then
            bx = 1
        Else
            bx = 0
        End If
        If bx > 0 Then
         For j = 0 To SC_LAST
            bx = ox - spx(j): by = oy - spy(j): bz = oz - spz(j)
            bd = bx * dx + by * dy + bz * dz
            If bd < 0 Then
                t = bd * bd - (bx * bx + by * by + bz * bz - spr2(j))
                If t > 0 Then
                    t = -bd - Sqr(t)
                    If t < tt Then
                        If t > 0.001 Then tt = t: k = j
                    End If
                End If
            End If
         Next
        End If
    End If
    If dy < -0.0001 Then
        t = -oy / dy
        If t < tt Then
            If t > 0.001 And t < TR_FAR Then tt = t: k = -1
        End If
    End If
    If depth = 2 Then primT = tt
    If k = -2 Then
        sp = dy * 1.7
        If sp < 0 Then sp = 0
        If sp > 1 Then sp = 1
        sp = sp * (2 - sp)
        cr = TR_HZR + (TR_SKR - TR_HZR) * sp
        cg = TR_HZG + (TR_SKG - TR_HZG) * sp
        cb = TR_HZB + (TR_SKB - TR_HZB) * sp
        Exit Sub
    End If
    px = ox + dx * tt: py = oy + dy * tt: pz = oz + dz * tt
    If k = -1 Then
        nx = 0: ny = 1: nz = 0
        cf = 1 - tt * 0.0222222222
        If cf < 0 Then cf = 0
        If ((CInt(Int(px * 0.8)) + CInt(Int(pz * 0.8))) And 1) = 0 Then
            br = 0.46 + 0.38 * cf: bg = 0.47 + 0.34 * cf: bb = 0.48 + 0.26 * cf
        Else
            br = 0.46 - 0.36 * cf: bg = 0.47 - 0.33 * cf: bb = 0.48 - 0.26 * cf
        End If
    Else
        nx = (px - spx(k)) * spri(k): ny = (py - spy(k)) * spri(k): nz = (pz - spz(k)) * spri(k)
        br = spcr(k): bg = spcg(k): bb = spcb(k)
    End If
    dn = dx * nx + dy * ny + dz * nz
    f1 = 1 + dn
    If k = -1 Then refl = 0.07 + 0.4 * f1 * f1 Else refl = sprefl(k) + (1 - sprefl(k)) * 0.45 * f1 * f1 * f1
    rx = dx - 2 * dn * nx: ry = dy - 2 * dn * ny: rz = dz - 2 * dn * nz
    lx = lgx - px: ly = lgy - py: lz = lgz - pz
    d2 = lx * lx + ly * ly + lz * lz
    dist = Sqr(d2)
    f1 = 1 / dist
    lx = lx * f1: ly = ly * f1: lz = lz * f1
    dif = nx * lx + ny * ly + nz * lz
    att = 2.6 / (1 + 0.03 * d2)
    sp = 0
    If dif > 0 Then
        j = 0
        Do While j <= SC_LAST
            bx = px - spx(j): by = py - spy(j): bz = pz - spz(j)
            bd = bx * lx + by * ly + bz * lz
            If bd < 0 Then
                t = bd * bd - (bx * bx + by * by + bz * bz - spr2(j))
                If t > 0 Then
                    bd = -bd - dist
                    If bd < 0 Or bd * bd < t Then j = 99
                End If
            End If
            j = j + 1
        Loop
        If j > 50 Then
            dif = 0
        ElseIf k >= 0 Then
            sp = rx * lx + ry * ly + rz * lz
            If sp > 0 Then
                For i = 1 To spshn(k)
                    sp = sp * sp
                Next
                sp = sp * spspec(k) * att
            Else
                sp = 0
            End If
        End If
    Else
        dif = 0
    End If
    f1 = 0.2 + 0.12 * ny
    r = br * (f1 * 0.9 + att * dif)
    g = bg * (f1 * 0.97 + att * dif * 0.94)
    b = bb * (f1 * 1.15 + att * dif * 0.85)
    If depth > 0 And refl > 0.04 Then
        If refl > 0.5 Or depth = 2 Then
            TrShade px, py, pz, rx, ry, rz, depth - 1
            r = r * (1 - refl) + cr * refl
            g = g * (1 - refl) + cg * refl
            b = b * (1 - refl) + cb * refl
        End If
    End If
    If k = -1 Then
        fg = tt * 0.0166666667
        fg = fg * fg
        r = r * (1 - fg) + TR_HZR * fg
        g = g * (1 - fg) + TR_HZG * fg
        b = b * (1 - fg) + TR_HZB * fg
    End If
    cr = r + sp: cg = g + sp * 0.96: cb = b + sp * 0.88
End Sub

' TrScreenRect stores the conservative screen-plane rectangle (centre pcu/pcv, half size prho) of sphere k.
Sub TrScreenRect(k As Integer)
    Dim cx, cy, cz, cf, d2 As Double
    cx = -pbx(k): cy = -pby(k): cz = -pbz(k)
    cf = cx * cfx + cy * cfy + cz * cfz
    d2 = cx * cx + cy * cy + cz * cz
    If cf < 0.5 Or d2 < 4 * spr2(k) Then
        pcu(k) = 0: pcv(k) = 0: prho(k) = 1E9
    Else
        pcu(k) = (cx * crx + cz * crz) / cf
        pcv(k) = (cx * cux + cy * cuy + cz * cuz) / cf
        prho(k) = 2.5 * spr(k) / Sqr(d2 - spr2(k))
    End If
End Sub

' RenderLevel traces a w x h picture from the camera into image img.
Public Sub RenderLevel(img As Integer, w As Integer, h As Integer)
    Dim x, y As Integer
    Dim st, u, v, rx0, ry0, rz0, dx, dy, dz, inv As Double
    Dim lcx, lcy, lcz, lc2, tl, pp, gl, lcf, lu, lv, rho As Double
    Dim rowGl As Boolean
    Dim k As Integer
    st = 1.15 / h
    For k = 0 To SC_LAST
        pbx(k) = cpx - spx(k): pby(k) = cpy - spy(k): pbz(k) = cpz - spz(k)
        pc(k) = pbx(k) * pbx(k) + pby(k) * pby(k) + pbz(k) * pbz(k) - spr2(k)
        TrScreenRect k
    Next
    lcx = lgx - cpx: lcy = lgy - cpy: lcz = lgz - cpz
    lc2 = lcx * lcx + lcy * lcy + lcz * lcz
    lcf = lcx * cfx + lcy * cfy + lcz * cfz
    lu = 0: lv = 0: rho = 1E9
    If lcf > 0.3 Then
        lu = (lcx * crx + lcz * crz) / lcf
        lv = (lcx * cux + lcy * cuy + lcz * cuz) / lcf
        rho = 1.8 / lcf
    End If
    For y = 0 To h - 1
        v = (h * 0.5 - y - 0.5) * st
        rowGl = Abs(v - lv) < rho
        actN = 0
        For k = 0 To SC_LAST
            If Abs(v - pcv(k)) < prho(k) Then act(actN) = k: actN = actN + 1
        Next
        rx0 = cfx + cux * v: ry0 = cfy + cuy * v: rz0 = cfz + cuz * v
        For x = 0 To w - 1
            u = (x + 0.5 - w * 0.5) * st
            dx = rx0 + crx * u: dy = ry0: dz = rz0 + crz * u
            inv = 1 / Sqr(dx * dx + dy * dy + dz * dz)
            dx = dx * inv: dy = dy * inv: dz = dz * inv
            primU = u
            TrShade cpx, cpy, cpz, dx, dy, dz, 2
            If rowGl And Abs(u - lu) < rho Then tl = lcx * dx + lcy * dy + lcz * dz Else tl = 0
            If tl > 0 And tl < primT Then
                pp = lc2 - tl * tl
                If pp < 1.6 Then
                    gl = 0.05 / (pp + 0.05) - 0.03
                    If gl > 0 Then cr = cr + gl * 1.6: cg = cg + gl * 1.5: cb = cb + gl * 1.2
                End If
            End If
            If cr > 1 Then cr = 1
            If cg > 1 Then cg = 1
            If cb > 1 Then cb = 1
            SetPixel img, x, y, RGB(CInt(Sqr(cr) * 255), CInt(Sqr(cg) * 255), CInt(Sqr(cb) * 255))
        Next
    Next
End Sub
