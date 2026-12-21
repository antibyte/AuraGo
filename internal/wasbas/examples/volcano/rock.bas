' rock.bas - the volcano itself: a faceted low-poly rock surface, its lava rivers and the walls that catch lava bombs.
' The top edge of a jittered grid of 26 x 8 cells follows a hand-made profile (concave flanks, a broken crater rim, a side
' vent); every cell is two triangles. Each facet keeps a normal and four precomputed light factors (cold moon from the
' upper left, the warm crater with distance falloff, the lava rivers, and light from above), so a frame only mixes five
' numbers per colour channel: the rock lights up when lightning, a firework or an eruption flares.
Import scene

Const NFAC = 416
Const BASEY = 408
Dim topXY() As Integer = {196, 398, 262, 392, 322, 382, 376, 366, 424, 342, 466, 310, 500, 276, 530, 244, 554, 214, 574, 190, 592, 162, 610, 176, 626, 190, 646, 198, 666, 192, 686, 180, 708, 170, 728, 192, 754, 188, 782, 214, 812, 240, 838, 254, 858, 242, 880, 262, 924, 306, 996, 358, 1090, 398}
Dim riverA() As Integer = {652, 200, 9, 672, 212, 8, 700, 224, 7, 724, 246, 8, 738, 276, 6, 766, 298, 7, 790, 330, 8, 808, 362, 9, 830, 394, 12}
Dim riverB() As Integer = {640, 200, 8, 622, 216, 7, 604, 240, 8, 586, 268, 6, 562, 296, 7, 550, 330, 8, 522, 352, 7, 502, 378, 9, 488, 394, 11}
Dim riverC() As Integer = {858, 250, 5, 864, 274, 5, 880, 300, 6, 876, 330, 7, 894, 356, 7, 912, 380, 8, 920, 394, 10}
Dim vx(242), vy(242), vz(242), lvx(100), lvy(100) As Double
Dim fax(415), fay(415), fbx(415), fby(415), fcx(415), fcy(415) As Double
Dim tt(415), tm(415), tc(415), tl(415), tu(415) As Double
Dim colF(415) As Integer
Dim rockTick As Integer
Dim mntUnder(28) As Vec2
Dim nLava As Integer

' ProfY is the height of the top edge of the rock at x, interpolated between the profile points.
Public Function ProfY(x As Double) As Double
    Dim i As Integer
    For i = 0 To 24
        If x < topXY(2 * i + 2) Then Exit For
    Next
    Dim u As Double = (x - topXY(2 * i)) / (topXY(2 * i + 2) - topXY(2 * i))
    Return topXY(2 * i + 1) + (topXY(2 * i + 3) - topXY(2 * i + 1)) * Max(0.0, Min(1.0, u))
End Function

' AddLava adds sample points along a river to the list the facet lighting measures its distance to.
Sub AddLava(xy() As Integer, n As Integer)
    Dim i, s As Integer
    For i = 0 To n - 2
        For s = 0 To 3
            lvx(nLava) = xy(3 * i) + (xy(3 * i + 3) - xy(3 * i)) * s / 4.0
            lvy(nLava) = xy(3 * i + 1) + (xy(3 * i + 4) - xy(3 * i + 1)) * s / 4.0
            nLava += 1
        Next
    Next
End Sub

' Facet fills facet f from the vertices p, q, r: its corners, its normal, and the four light factors times its tone.
Sub Facet(f As Integer, p As Integer, q As Integer, r As Integer)
    Dim ux, uy, uz, wx, wy, wz, nx, ny, nz, m, cx, cy, cz, dx, dy, dz, dist, d, dm, tone As Double
    Dim s As Integer
    fax(f) = vx(p): fay(f) = vy(p)
    fbx(f) = vx(q): fby(f) = vy(q)
    fcx(f) = vx(r): fcy(f) = vy(r)
    ux = vx(q) - vx(p): uy = vy(q) - vy(p): uz = vz(q) - vz(p)
    wx = vx(r) - vx(p): wy = vy(r) - vy(p): wz = vz(r) - vz(p)
    nx = uy * wz - uz * wy
    ny = uz * wx - ux * wz
    nz = ux * wy - uy * wx
    If nz < 0 Then
        nx = -nx: ny = -ny: nz = -nz
    End If
    m = Max(0.0001, Sqr(nx * nx + ny * ny + nz * nz))
    nx = nx / m: ny = ny / m: nz = nz / m
    cx = (vx(p) + vx(q) + vx(r)) / 3
    cy = (vy(p) + vy(q) + vy(r)) / 3
    cz = (vz(p) + vz(q) + vz(r)) / 3
    tone = 0.78 + 0.44 * Hsh01(f * 5 + 9)
    dx = CRATERX - cx: dy = CRATERY - 14 - cy: dz = 150 - cz
    dist = Sqr(dx * dx + dy * dy + dz * dz) + 1
    d = Max(0.0, (nx * dx + ny * dy + nz * dz) / dist) / (1 + (dist / 230) * (dist / 230))
    dm = 1000000000.0
    For s = 0 To nLava - 1
        dm = Min(dm, (cx - lvx(s)) * (cx - lvx(s)) + (cy - lvy(s)) * (cy - lvy(s)))
    Next
    tt(f) = tone
    tm(f) = tone * Max(0.0, -0.55 * nx - 0.5 * ny + 0.67 * nz)
    tc(f) = tone * d
    tl(f) = tone * (0.55 + 0.45 * Max(0.0, -ny)) / (1 + dm / 2500)
    tu(f) = tone * Max(0.0, -ny)
End Sub

' BuildRock makes the grid, the facets and the walls: 14 strips that follow the top edge, so lava bombs and blobs land
' on the flanks, and a ground in the sea.
Public Sub BuildRock()
    Dim i, j, k, f, a, c As Integer
    Dim x, y, yt, t, dd, w, top As Double
    Dim ridge(26) As Double
    AddLava riverA, 9
    AddLava riverB, 9
    AddLava riverC, 7
    For i = 0 To 26
        ridge(i) = (Hsh01(i * 37 + 3) - 0.5) * 2
    Next
    For j = 0 To 8
        For i = 0 To 26
            k = j * 27 + i
            x = topXY(2 * i)
            yt = topXY(2 * i + 1)
            t = j / 8.0
            If j > 0 AndAlso j < 8 Then
                x += (Hsh01(k * 3 + 1) - 0.5) * 14
                t += (Hsh01(k * 3 + 2) - 0.5) * 0.07
            End If
            y = yt + (BASEY - yt) * t
            dd = (x - 646) / 520
            vx(k) = x
            vy(k) = y
            vz(k) = 130 * (1 - dd * dd) + 0.45 * (y - yt) + ridge(i) * (0.35 + 0.65 * j / 8.0) * 17 + (Hsh01(k * 3) - 0.5) * 20
        Next
    Next
    f = 0
    For j = 0 To 7
        For i = 0 To 25
            a = j * 27 + i
            c = a + 27
            If (i + j) Mod 2 = 0 Then
                Facet f, a, a + 1, c + 1
                Facet f + 1, a, c + 1, c
            Else
                Facet f, a, a + 1, c
                Facet f + 1, a + 1, c + 1, c
            End If
            f += 2
        Next
    Next
    For i = 0 To 26
        mntUnder(i) = Vec2(topXY(2 * i), topXY(2 * i + 1))
    Next
    mntUnder(27) = Vec2(1090, BASEY)
    mntUnder(28) = Vec2(196, BASEY)
    w = 65
    For i = 0 To 13
        top = Max(ProfY(190 + i * w), Max(ProfY(190 + i * w + w / 2), ProfY(190 + i * w + w))) + 6
        k = ParticleWall(190 + i * w, top, w, BASEY - top)
    Next
    k = ParticleGround(HORIZON + 14)
End Sub

' DrawRiver draws one lava river from its points (x, y, width): a dark crust edge, an orange body and a white-yellow
' core, each width following the river, then bright pulses that flow down it.
Sub DrawRiver(xy() As Integer, n As Integer, ph As Double, fl As Double)
    Dim i, k, g As Integer
    Dim wv, f, x, y, dx, dy As Double
    Dim col(2) As Integer
    col(0) = Shade(&H3A1204, 0.7 + 0.4 * heat)
    col(1) = Shade(&HFF6A14, 0.9 * heat * fl)
    col(2) = Shade(&HFFE8A8, 0.9 * heat * fl)
    For k = 0 To 2
        For i = 0 To n - 1
            wv = xy(3 * i + 2)
            If k = 0 Then wv += 5
            If k = 2 Then wv = Max(2.0, wv * 0.42)
            If i < n - 1 Then
                LineWidth wv
                Line xy(3 * i), xy(3 * i + 1), xy(3 * i + 3), xy(3 * i + 4), col(k)
            End If
            Circle xy(3 * i), xy(3 * i + 1), wv / 2, col(k)
        Next
    Next
    SetBlend 1
    For k = 0 To 2
        f = st * 0.12 + ph + k / 3.0
        f = (f - Int(f)) * (n - 1)
        i = CInt(Int(f))
        f = f - i
        x = xy(3 * i) + (xy(3 * i + 3) - xy(3 * i)) * f
        y = xy(3 * i + 1) + (xy(3 * i + 4) - xy(3 * i + 1)) * f
        dx = xy(3 * i + 3) - xy(3 * i): dy = xy(3 * i + 4) - xy(3 * i + 1)
        wv = Sqr(dx * dx + dy * dy) + 0.001
        dx = dx / wv * 22: dy = dy / wv * 22
        For g = 0 To 5
            LineWidth 30 - 5 * g
            SetAlpha Min(1.0, heat) * (0.045 + 0.02 * g)
            Line x - dx, y - dy, x + dx * 0.3, y + dy * 0.3, Shade(&HFF7A20, 0.7 + 0.12 * g)
        Next
        SetAlpha 0.5 * Min(1.0, heat)
        LineWidth 3
        Line x - dx * 0.5, y - dy * 0.5, x, y, Shade(&HFFF0C0, heat)
        SetAlpha 1
        LineWidth 1
    Next
    SetBlend 0
End Sub

' DrawRock draws the underlay, the 416 lit facets (half of them get a fresh colour each frame), the moonlit and the glowing rim, the three rivers and the crater lake.
Public Sub DrawRock()
    Dim f, i As Integer
    Dim aR, aG, aB, mR, mG, mB, cR, cG, cB, lR, lG, lB, uR, uG, uB, ci, li, fl, fu, ms As Double
    Layer 1
    FillPolygon mntUnder, &H0C0A14
    ms = 0.5 * (1 - 0.78 * storm)
    ci = 0.5 * (1 + 3 * eruption)
    fl = 0.92 + 0.08 * Tri(st * 6)
    li = 0.95 * (1 + 0.5 * eruption) * fl
    fu = Min(1.5, flash * 1.4)
    aR = 70 * 0.2 * (1 - 0.5 * storm): aG = 62 * 0.2 * (1 - 0.5 * storm): aB = 74 * 0.3 * (1 - 0.5 * storm)
    mR = 70 * 0.7 * ms: mG = 62 * 0.75 * ms: mB = 74 * ms
    cR = 70 * ci: cG = 62 * 0.42 * ci: cB = 74 * 0.12 * ci
    lR = 70 * li: lG = 62 * 0.36 * li: lB = 74 * 0.07 * li
    uR = 70 * (0.75 * fu + 0.45 * eruption + ((fwCol \ 65536) And 255) / 255.0 * fwGlow * 0.55)
    uG = 62 * (0.85 * fu + 0.14 * eruption + ((fwCol \ 256) And 255) / 255.0 * fwGlow * 0.55)
    uB = 74 * (1.0 * fu + 0.05 * eruption + (fwCol And 255) / 255.0 * fwGlow * 0.55)
    rockTick += 1
    For f = 0 To NFAC - 1
        If rockTick < 3 OrElse (f And 1) = (rockTick And 1) Then colF(f) = RGB(Min(255, CInt(aR * tt(f) + mR * tm(f) + cR * tc(f) + lR * tl(f) + uR * tu(f))), Min(255, CInt(aG * tt(f) + mG * tm(f) + cG * tc(f) + lG * tl(f) + uG * tu(f))), Min(255, CInt(aB * tt(f) + mB * tm(f) + cB * tc(f) + lB * tl(f) + uB * tu(f))))
        Triangle fax(f), fay(f), fbx(f), fby(f), fcx(f), fcy(f), colF(f)
    Next
    SetBlend 1
    LineWidth 2
    SetAlpha 0.4 * (1 - 0.7 * storm)
    For i = 0 To 8
        Line topXY(2 * i), topXY(2 * i + 1), topXY(2 * i + 2), topXY(2 * i + 3), &H8FA0D8
    Next
    For i = 17 To 25
        Line topXY(2 * i), topXY(2 * i + 1), topXY(2 * i + 2), topXY(2 * i + 3), &H5A6AA0
    Next
    SetAlpha Min(1.0, 0.55 * heat)
    For i = 9 To 16
        Line topXY(2 * i), topXY(2 * i + 1), topXY(2 * i + 2), topXY(2 * i + 3), &HFF8A3A
    Next
    SetAlpha 1
    SetBlend 0
    DrawRiver riverB, 9, 0.37, fl
    DrawRiver riverA, 9, 0, fl
    DrawRiver riverC, 7, 0.71, fl
    Ellipse CRATERX, CRATERY - 3, 44, 7.5, Shade(&HE04A10, heat)
    Ellipse CRATERX, CRATERY - 4, 31, 4.8, Shade(&HFFA030, heat)
    Ellipse CRATERX + 4, CRATERY - 5, 15, 2.6, Shade(&HFFF0B0, heat)
    LineWidth 1
    DrawParticles craterL
End Sub
