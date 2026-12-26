' EISENFLUT - erode.bas: the shape of the land. One recipe per biome, hydraulic erosion by water drops in blocks on
' all cores (each block works on a copy with a margin, the results are blended), then thermal slumping.
Import state
Import maths
Public Const SEA = -3.0 ' level of the frozen lake and of the lava
Public Dim surfG, surfN, surfE As Integer ' detail textures of the biome: grain, normals, lava fissures
Public Dim hg(,) As Single ' heights, (row z, column x)
Public Dim tn As Integer = 64 ' cells per side
Public Dim tc As Double = 15 ' cell size in metres
Const BL = 32 ' block side in cells
Const BM = 10 ' margin
Const BW = 53 : Dim ox, oz, duneW, mesaW As Double
Dim lx, lz As Double ' middle of the frozen lake
Dim sd As Integer

Public Function Fbm(x As Double, z As Double, s As Integer) As Double
    Return Noise2(x, z, s) * 0.57 + Noise2(x * 2.03, z * 2.03, s + 1) * 0.29 + Noise2(x * 4.11, z * 4.11, s + 2) * 0.14
End Function

' Ridged noise: sharp crests, 0 to 1.
Function Ridge(x As Double, z As Double, s As Integer) As Double
    Dim a As Double = 1 - Abs(2 * Noise2(x, z, s) - 1) : Dim b As Double = 1 - Abs(2 * Noise2(x * 2.2, z * 2.2, s + 7) - 1)
    Return a * a * 0.72 + b * b * 0.28
End Function

' The raw height of a point before erosion.
Public Function TerRaw(x As Double, z As Double) As Double
    Dim u As Double = x + ox + (Fbm(x * 0.008, z * 0.008, sd + 11) - 0.5) * 70 : Dim w As Double = z + oz + (Fbm(x * 0.008, z * 0.008, sd + 23) - 0.5) * 70
    Dim r As Double = Sqr(Sqr(x * x * x * x + z * z * z * z)) / 480 : Dim h, m, c, k, d As Double : Dim border As Double = Smooth(0.68, 1.04, r)
    If biome = B_DESERT Then
        h = Fbm(u / 170, w / 170, sd) * 34 - 15 : m = Fbm(u / 120, w / 120, sd + 3) + (mesaW - 1) * 0.05 - (1 - Smooth(60, 170, Sqr(x * x + z * z))) * 0.14
        h += Smooth(0.55, 0.575, m) * 15 + Smooth(0.625, 0.65, m) * 12 + Smooth(0.57, 0.77, m) * 5 : c = Abs(Fbm(u / 170, w / 170, sd + 5) - 0.5)
        h -= (1 - Smooth(0.008, 0.042, c)) * 13 : k = (u * 0.8 + w * 0.6) / 34 + Fbm(u / 90, w / 90, sd + 9) * 2.4 : k -= Int(k)
        d = Smooth(0.42, 0.62, Fbm(u / 260, w / 260, sd + 8) + (duneW - 1) * 0.1) * (1 - Smooth(0.55, 0.6, m))
        h += d * If(k < 0.74, Smooth(0, 1, k / 0.74), 1 - (k - 0.74) / 0.26) * (3.5 + 6 * Noise2(u / 75, w / 75, sd + 4))
        h += border * (14 + 52 * Ridge(u / 170, w / 170, sd + 6)) + Smooth(0.55, 0.7, Fbm(u / 95, w / 95, sd + 3)) * border * 18
    ElseIf biome = B_ICE Then
        h = Fbm(u / 170, w / 170, sd) * 18 - 5 : h += Ridge(u / 130, w / 130, sd + 3) * 11 * Smooth(0.4, 0.65, Noise2(u / 210, w / 210, sd + 4))
        m = Ridge(u / 46, w / 46, sd + 5) ' broken plates with crevasses between them
        k = Smooth(0.52, 0.68, Noise2(u / 180, w / 180, sd + 6)) : h += k * (Int(Noise2(u / 34, w / 34, sd + 7) * 4) * 1.4 - Smooth(0.9, 0.99, m) * 7)
        h += border * (10 + 68 * Ridge(u / 185, w / 185, sd + 8) * (0.6 + 0.6 * Noise2(u / 80, w / 80, sd + 2)))
        d = Sqr((x - lx) * (x - lx) + (z - lz) * (z - lz)) + (Fbm(x / 55, z / 55, sd + 9) - 0.5) * 70 : h = Mix(SEA - 5, h, Smooth(68, 112, d))
    Else
        m = Fbm(u / 150, w / 150, sd) * 6.5 : k = Int(m)
        h = (k + Smooth(0.72, 0.96, m - k)) * 6.5 - 13 ' basalt terraces
        h += (Noise2(u / 21, w / 21, sd + 2) - 0.5) * 2.2 : c = Abs(Fbm(u / 165, w / 165, sd + 5) - 0.5)
        h = Mix(SEA - 4, h, Max(Smooth(0.008, 0.034, c), 1 - Smooth(45, 95, Sqr(x * x + z * z)))) : h += border * (8 + 55 * Ridge(u / 160, w / 160, sd + 8))
    End If
    Return h
End Function

' TerShape lays out a new field from a seed; the mission sets the balance of dunes and mesas.
Public Sub TerShape(s As Integer)
    tn = If(tiny, 30, 320) : tc = 960.0 / tn : ReDim hg(tn, tn) : sd = (s And 65535) * 31 + 7 : ox = Hash2(s, 1, 5) * 4000 : oz = Hash2(s, 2, 5) * 4000
    duneW = If(mission = 2 Or mission = 0, 1.9, 0.6) : mesaW = If(mission = 2, -0.2, If(mission = 0, 1.3, 1.6)) : Dim a As Double = Hash2(sd, mission, 9) * 6.283
    lx = CosR(a) * 150 : lz = SinR(a) * 150 : Dim i, j As Integer
    Parallel For j = 0 To tn
        For i = 0 To tn : hg(j, i) = CSng(TerRaw(i * tc - 480, j * tc - 480)) : Next
    Next
End Sub

' TerRain lets it rain for one round: every block gets perBlock drops on its own copy; the block grid shifts from
' round to round. The loop only touches its own row of blk, so that little data travels to the workers.
Public Sub TerRain(round As Integer, perBlock As Integer)
    Dim nb As Integer = tn \ BL + 1 : Dim shift As Integer = (round * 13) Mod BL : Dim total As Integer = nb * nb : Dim blk(total - 1, BW * BW - 1) As Single
    Dim b, i, j, gi, gj As Integer
    For b = 0 To total - 1
        For j = 0 To BW - 1
            gj = CInt(Max(0, Min(tn, (b \ nb) * BL - shift - BM + j)))
            For i = 0 To BW - 1 : blk(b, j * BW + i) = hg(gj, CInt(Max(0, Min(tn, (b Mod nb) * BL - shift - BM + i)))) : Next
        Next
    Next
    Parallel For b = 0 To total - 1
        Dim h(BW * BW - 1) As Single : Dim i2, j2, d, k, ix, iz, seed, life As Integer
        Dim px, pz, dx, dz, vel, water, sed, fx, fz, h00, h10, h01, h11, gx, gz, l, old, nh, dh, cap, amt As Double
        For k = 0 To BW * BW - 1 : h(k) = blk(b, k) : Next
        seed = (b * 7919 + round * 104729 + sd) And 2147483647
        For d = 1 To perBlock
            seed = (seed * 1103515245 + 12345) And 2147483647 : px = BM - 4 + (seed \ 65536) / 32768.0 * (BL + 8) : seed = (seed * 1103515245 + 12345) And 2147483647
            pz = BM - 4 + (seed \ 65536) / 32768.0 * (BL + 8) : dx = 0 : dz = 0 : vel = 1 : water = 1 : sed = 0
            For life = 1 To 34
                ix = CInt(Int(px)) : iz = CInt(Int(pz)) : fx = px - ix : fz = pz - iz : k = iz * BW + ix : h00 = h(k) : h10 = h(k + 1) : h01 = h(k + BW)
                h11 = h(k + BW + 1) : gx = (h10 - h00) * (1 - fz) + (h11 - h01) * fz : gz = (h01 - h00) * (1 - fx) + (h11 - h10) * fx
                old = h00 + (h10 - h00) * fx + (h01 - h00) * fz + (h00 - h10 - h01 + h11) * fx * fz : dx = dx * 0.25 - gx * 0.75 : dz = dz * 0.25 - gz * 0.75
                l = Sqr(dx * dx + dz * dz)
                If l < 0.0001 Then Exit For
                dx /= l : dz /= l : px += dx : pz += dz
                If px < 1 Or pz < 1 Or px >= BW - 2 Or pz >= BW - 2 Then Exit For
                i2 = CInt(Int(px)) : j2 = CInt(Int(pz))
                nh = h(j2 * BW + i2) * (1 - (px - i2)) * (1 - (pz - j2)) + h(j2 * BW + i2 + 1) * (px - i2) * (1 - (pz - j2)) + h(j2 * BW + BW + i2) * (1 - (px - i2)) * (pz - j2) + h(j2 * BW + BW + i2 + 1) * (px - i2) * (pz - j2)
                dh = nh - old : cap = Max(-dh, 0.05) * vel * water * 2.6
                If sed > cap Or dh > 0 Then amt = If(dh > 0, Min(dh, sed), (sed - cap) * 0.3) Else amt = -Min((cap - sed) * 0.28, -dh)
                sed -= amt : h(k) = CSng(h(k) + amt * (1 - fx) * (1 - fz)) : h(k + 1) = CSng(h(k + 1) + amt * fx * (1 - fz))
                h(k + BW) = CSng(h(k + BW) + amt * (1 - fx) * fz) : h(k + BW + 1) = CSng(h(k + BW + 1) + amt * fx * fz) : vel = Sqr(Max(0.01, vel * vel - dh * 0.6))
                water *= 0.95
            Next
        Next
        For k = 0 To BW * BW - 1 : blk(b, k) = h(k) : Next
    Next
    ' blend: every block counts with a tent weight that is 0 at the edge of its copy
    Dim w(tn, tn), ws(tn, tn) As Single : Dim t As Double
    For b = 0 To total - 1
        For j = 0 To BW - 1
            gj = (b \ nb) * BL - shift - BM + j
            If gj < 0 Or gj > tn Then Continue For
            For i = 0 To BW - 1
                gi = (b Mod nb) * BL - shift - BM + i
                If gi < 0 Or gi > tn Then Continue For
                t = Min(1.0, Min(i, BW - 1 - i) / 16.0) * Min(1.0, Min(j, BW - 1 - j) / 16.0) + 0.0001
                w(gj, gi) = CSng(w(gj, gi) + t * (blk(b, j * BW + i) - hg(gj, gi))) : ws(gj, gi) = CSng(ws(gj, gi) + t)
            Next
        Next
    Next
    For j = 0 To tn
        For i = 0 To tn
            If ws(j, i) > 0 Then hg(j, i) = CSng(hg(j, i) + w(j, i) / ws(j, i))
        Next
    Next
End Sub

' TerThermal lets slopes steeper than the talus slide and takes the spikes out of the erosion.
Public Sub TerThermal()
    Dim o(tn, tn) As Single : Dim i, j, k As Integer : Dim h, d, sum, n As Double : Dim talus As Double = tc * 0.9
    For j = 0 To tn
        For i = 0 To tn
            h = hg(j, i) : sum = 0 : n = 0
            For k = 0 To 3
                d = hg(CInt(Max(0, Min(tn, j + If(k = 0, 1, If(k = 1, -1, 0))))), CInt(Max(0, Min(tn, i + If(k = 2, 1, If(k = 3, -1, 0)))))) - h
                If Abs(d) > talus Then sum += (d - talus * If(d > 0, 1, -1)) * 0.18
                n += d
            Next
            o(j, i) = CSng(h + sum + n * 0.045)
        Next
    Next
    For j = 0 To tn
        For i = 0 To tn : hg(j, i) = o(j, i) : Next
    Next
End Sub

' Value noise with period p in both directions.
Public Function TerTile(x As Double, y As Double, p As Integer, s As Integer) As Double
    Dim xi As Integer = CInt(Int(x)) : Dim yi As Integer = CInt(Int(y)) : Dim fx As Double = x - xi : Dim fy As Double = y - yi : fx = fx * fx * (3 - 2 * fx)
    fy = fy * fy * (3 - 2 * fy) : Dim a As Double = Hash2(xi Mod p, yi Mod p, s) : Dim b As Double = Hash2((xi + 1) Mod p, yi Mod p, s)
    Dim c As Double = Hash2(xi Mod p, (yi + 1) Mod p, s) : Dim d As Double = Hash2((xi + 1) Mod p, (yi + 1) Mod p, s)
    Return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy
End Function

' Distance to the nearest cell border of a tiled cell pattern with p cells per side (0 on the crack).
Function Crack(x As Double, y As Double, p As Integer, s As Integer) As Double
    Dim xi As Integer = CInt(Int(x)) : Dim yi As Integer = CInt(Int(y)) : Dim i, j, a, b As Integer : Dim d, dx, dy As Double : Dim f1 As Double = 9
    Dim f2 As Double = 9
    For j = -1 To 1
        For i = -1 To 1
            a = (xi + i + p) Mod p : b = (yi + j + p) Mod p : dx = xi + i + 0.15 + 0.7 * Hash2(a, b, s) - x : dy = yi + j + 0.15 + 0.7 * Hash2(a, b, s + 1) - y
            d = Sqr(dx * dx + dy * dy)
            If d < f1 Then
                f2 = f1 : f1 = d
            ElseIf d < f2 Then
                f2 = d
            End If
        Next
    Next
    Return f2 - f1
End Function

' The detail textures of the biome (surfG, surfN, surfE): grain (colour), ripples, cracked ice or basalt (normal) and lava fissures.
Public Sub TerTextures()
    Dim n As Integer = If(tiny, 16, 256) : Dim x, y, c, im As Integer : Dim u, w, t, a, gx, gy, l As Double : Dim hb(n - 1, n - 1) As Single
    If surfG <> 0 Then
        FreeTexture surfG : FreeTexture surfN
    End If
    If surfE <> 0 Then FreeTexture surfE
    surfE = 0
    Parallel For y = 0 To n - 1
        Dim x2 As Integer : Dim u2, w2, h, q As Double
        For x2 = 0 To n - 1
            u2 = x2 * 1.0 / n : w2 = y * 1.0 / n
            If biome = B_DESERT Then
                q = w2 * 9 + TerTile(u2 * 4, w2 * 4, 4, 3) * 1.6 + TerTile(u2 * 11, w2 * 11, 11, 4) * 0.35 : q -= Int(q) : h = If(q < 0.7, q / 0.7, (1 - q) / 0.3)
                h = h * h * Smooth(0.2, 0.8, TerTile(u2 * 3, w2 * 3, 3, 6)) * 1.7 + TerTile(u2 * 64, w2 * 64, 64, 5) * 0.35
            ElseIf biome = B_ICE Then
                q = Crack(u2 * 5 + TerTile(u2 * 16, w2 * 16, 16, 2) * 0.3, w2 * 5, 5, 12)
                h = -1.1 * (1 - Smooth(0.0, 0.045, q)) * Smooth(0.45, 0.7, TerTile(u2 * 3, w2 * 3, 3, 6)) + TerTile(u2 * 6, w2 * 6, 6, 9) * 1.7 + TerTile(u2 * 13, w2 * 13, 13, 8) * 0.8 + TerTile(u2 * 48, w2 * 48, 48, 5) * 0.4
            Else
                q = Crack(u2 * 7 + TerTile(u2 * 20, w2 * 20, 20, 2) * 0.35, w2 * 7 + TerTile(u2 * 20, w2 * 20, 20, 8) * 0.35, 7, 22)
                h = Smooth(0.0, 0.13, q) * 1.2 + TerTile(u2 * 9, w2 * 9, 9, 3) * 2 + TerTile(u2 * 32, w2 * 32, 32, 5) * 1.4 + TerTile(u2 * 96, w2 * 96, 96, 6) * 0.5
            End If
            hb(y, x2) = CSng(h)
        Next
    Next
    Dim lut(255) As Integer
    For x = 0 To 255
        a = x / 255.0 : lut(x) = CInt(255 * If(a <= 0.0031308, 12.92 * a, 1.055 * a ^ 0.41667 - 0.055))
    Next
    im = CreateImage(n, n)
    For y = 0 To n - 1
        For x = 0 To n - 1
            gx = (hb(y, (x + n - 1) Mod n) - hb(y, (x + 1) Mod n)) * 0.75 : gy = (hb((y + 1) Mod n, x) - hb((y + n - 1) Mod n, x)) * 0.75
            l = 127 / Sqr(gx * gx + gy * gy + 1) : SetPixel im, x, y, RGB(lut(CInt(128 + gx * l)), lut(CInt(128 + gy * l)), lut(CInt(128 + l)))
        Next
    Next
    surfN = CreateTexture(im)
    For y = 0 To n - 1
        For x = 0 To n - 1
            u = x * 1.0 / n : w = y * 1.0 / n : t = TerTile(u * 5, w * 5, 5, 14) * 0.45 + TerTile(u * 19, w * 19, 19, 15) * 0.35 + TerTile(u * 64, w * 64, 64, 16) * 0.2
            a = Hash2(x, y, 17)
            c = CInt(Clamp(216 + 56 * (t - 0.5) + If(a > 0.975, -40, If(a < 0.02, 22, 0)) + If(biome = B_ICE, 36, 0) + If(biome = B_LAVA, hb(y, x) * 9 - 22, 0), 90, 255))
            SetPixel im, x, y, RGB(c, c, c)
        Next
    Next
    surfG = CreateTexture(im) : TextureRepeat surfN, If(biome = B_ICE, 1.3, 2.7), If(biome = B_ICE, 1.3, 2.7)
    If biome = B_LAVA Then
        ' glowing fissures: a yellow core, orange walls and a dull red rim, with ragged edges
        FreeImage im : n = If(tiny, 16, 512) : im = CreateImage(n, n) : Dim fis(n - 1, n - 1) As Integer
        Parallel For y = 0 To n - 1
            Dim x3 As Integer : Dim u3, w3, q3, t3 As Double
            For x3 = 0 To n - 1
                u3 = x3 * 4.0 / n : w3 = y * 4.0 / n
                t3 = Crack(u3 + TerTile(u3 * 4, w3 * 4, 16, 2) * 0.45 + TerTile(u3 * 24, w3 * 24, 96, 5) * 0.035, w3 + TerTile(u3 * 4, w3 * 4, 16, 7) * 0.45 + TerTile(u3 * 24, w3 * 24, 96, 9) * 0.035, 4, 33)
                q3 = Smooth(0.5, 0.8, TerTile(u3 * 0.75, w3 * 0.75, 3, 44)) : t3 += (1 - q3) * 0.06
                fis(y, x3) = MixRGB(MixRGB(RGB(255, 214, 120), RGB(255, 120, 14), t3 * 80), MixRGB(RGB(150, 16, 0), 0, (t3 - 0.028) * 38), (t3 - 0.012) * 70)
            Next
        Next
        For y = 0 To n - 1
            For x = 0 To n - 1 : SetPixel im, x, y, fis(y, x) : Next
        Next
        surfE = CreateTexture(im) : TextureRepeat surfE, 0.21, 0.21
    End If
    FreeImage im
End Sub
