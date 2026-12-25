' EISENFLUT - props.bas: scenery merged into one mesh per region and material: rocks, mesa pillars, ice spikes,
' basalt columns, glowing crystals, tank and ship wrecks, pylons with cables and ruins. Building sites stay free.
Import state
Import maths
Import kit
Import erode
Import terrain
Const RG = 4 ' regions per side
Dim stone(15), metal(15), shine(15) As Integer : Dim pm, mm, gm As Integer

Public Sub PropsFree()
    Dim i As Integer
    For i = 0 To 15
        If stone(i) <> 0 Then FreeEntity stone(i)
        If metal(i) <> 0 Then FreeEntity metal(i)
        If shine(i) <> 0 Then FreeEntity shine(i)
        stone(i) = 0 : metal(i) = 0 : shine(i) = 0
    Next
End Sub

' A faceted boulder: rings of points with random radius, flattened by sy, sunk into the ground.
Sub Rock(x As Double, y As Double, z As Double, r As Double, sy As Double, col As Integer, n As Integer)
    Dim i, k, v, first, a, b As Integer : Dim ang, rr, t, h As Double : first = -1
    For k = 0 To 3
        h = If(k = 0, -0.45, If(k = 1, 0.15, If(k = 2, 0.72, 1.05))) : t = If(k = 0, 0.85, If(k = 1, 1.0, If(k = 2, 0.68, 0.12)))
        For i = 0 To n - 1
            ang = (i + k * 0.5) * 6.2832 / n : rr = r * t * (0.7 + 0.6 * Rn())
            v = AddVertex(pm, x + CosR(ang) * rr, y + h * r * sy * (0.8 + 0.4 * Rn()), z - SinR(ang) * rr)
            VertexColor pm, v, MixRGB(RGB(0, 0, 0), col, 0.62 + 0.16 * k + 0.12 * Rn())
            If first < 0 Then first = v
        Next
    Next
    For k = 0 To 2
        For i = 0 To n - 1
            a = first + k * n + i : b = first + k * n + (i + 1) Mod n : AddTriangle pm, a, b, b + n : AddTriangle pm, a, b + n, a + n
        Next
    Next
    For i = 1 To n - 2 : AddTriangle pm, first + 3 * n, first + 3 * n + i, first + 3 * n + i + 1 : Next
End Sub

' A mesa or butte: a debris skirt and sloped, gullied walls banded in the strata colours of the cliffs around it.
Sub Butte(x As Double, z As Double, r As Double, tall As Double)
    Dim k, i, v, first, a, b As Integer : Dim y0 As Double = HeightAt(x, z) - 3 : Dim h, q, rr, ang, px, py, pz As Double
    Dim turn As Double = Rn() * 6.283 : Dim long As Double = RnR(1.1, 1.8) : first = -1
    For k = 0 To 15
        h = tall * If(k < 3, k * 0.11, 0.25 + (k - 3) * 0.063)
        q = If(k < 3, If(k = 0, 2.1, If(k = 1, 1.55, 1.14)), If(k = 15, 0.4, 1.08 - (k - 3) * 0.022 + 0.16 * (Noise2(k * 1.7, x, 5) - 0.5)))
        For i = 0 To 15
            ang = i * 0.3927 : rr = r * q * (0.62 + 0.55 * Noise2(x + CosR(ang) * 2.4, z + SinR(ang) * 2.4, 8) + 0.22 * (Noise2(i * 1.3, k * 0.9, 9) - 0.5))
            px = x + CosR(ang) * rr * long * CosR(turn) - SinR(ang) * rr * SinR(turn) : pz = z - CosR(ang) * rr * long * SinR(turn) - SinR(ang) * rr * CosR(turn)
            py = y0 + h * (0.92 + 0.16 * Noise2(i * 0.5, z, 3))
            v = AddVertex(pm, px, py, pz) : VertexColor pm, v, TerTint(px, pz, py, If(k = 15, 0.94, If(k < 3, 0.82, 0.55)), If(k < 2, 0.7, 0.7 + 0.45 * Noise2(i * 0.8, k * 1.3, 4)), 1)
            If first < 0 Then first = v
        Next
    Next
    For k = 0 To 14
        For i = 0 To 15
            a = first + k * 16 + i : b = first + k * 16 + (i + 1) Mod 16 : AddTriangle pm, a, b, b + 16 : AddTriangle pm, a, b + 16, a + 16
        Next
    Next
    For i = 1 To 14 : AddTriangle pm, first + 240, first + 240 + i, first + 240 + i + 1 : Next
    For i = 0 To 13
        ang = Rn() * 6.283 : rr = r * RnR(1.3, 2.4) : px = x + CosR(ang) * rr : pz = z + SinR(ang) * rr
        Rock px, HeightAt(px, pz), pz, RnR(0.5, 2.0), RnR(0.5, 0.9), TerTint(px, pz, HeightAt(px, pz) + 4, 0.6, 1, 1), 6
    Next
End Sub

' A burnt-out tank: tilted hull, turret, barrel in the sand and broken skirts.
Sub Wreck(x As Double, z As Double, s As Double)
    Dim c As Integer = If(biome = B_ICE, RGB(92, 104, 120), RGB(96, 70, 54)) : Dim d As Integer = RGB(46, 42, 42) : Dim yaw As Double = Rn() * 360
    KitPose x, HeightAt(x, z) - 0.3 * s, z, RnR(-12, 12), yaw, RnR(-18, 18) : Box mm, 0, 0.7 * s, 0, 3.4 * s, 1.0 * s, 5.6 * s, c, 0.8, 0.2 * s
    Box mm, -1.9 * s, 0.4 * s, 0, 0.8 * s, 0.9 * s, 6.0 * s, d, 0.85, 0.2 * s : Box mm, 1.9 * s, 0.3 * s, 0.8 * s, 0.8 * s, 0.8 * s, 3.8 * s, d, 0.85, 0.2 * s
    Box mm, 0.2 * s, 1.55 * s, 0.4 * s, 2.0 * s, 0.8 * s, 2.4 * s, c, 0.7, 0.25 * s
    Tube mm, 0.2 * s, 1.6 * s, -0.6 * s, 0.9 * s, 0.6 * s, -4.4 * s, 0.17 * s, 0.14 * s, 8, d : Box mm, -0.9 * s, 1.35 * s, 2.3 * s, 1.1 * s, 0.25 * s, 0.9 * s, d
    KitReset
End Sub

' A crashed ship: ribbed hull half buried, broken spine and a fin.
Sub Ship(x As Double, z As Double, s As Double)
    Dim c As Integer = If(biome = B_LAVA, RGB(84, 76, 80), RGB(142, 122, 108)) : Dim i As Integer : KitPose x, HeightAt(x, z) - 2 * s, z, -14, Rn() * 360, 9
    Tube mm, 0, 2 * s, -16 * s, 0, 4 * s, 6 * s, 3.4 * s, 5.2 * s, 9, c : Tube mm, 0, 4 * s, 6 * s, 0, 4 * s, 14 * s, 5.2 * s, 4 * s, 9, RGB(70, 62, 62)
    Tube mm, 0, 2 * s, -16 * s, 0, 1 * s, -24 * s, 3.4 * s, 0.6 * s, 9, c
    For i = 0 To 6
        Box mm, 0, 4.4 * s, (-11 + i * 3.6) * s, 10.6 * s - Abs(i - 4) * 0.8 * s, 0.7 * s, 0.9 * s, RGB(58, 52, 54), 0.7
        Tube mm, 0, 5 * s, (15 + i * 1.7) * s, (i - 3) * 1.6 * s, (7 - i) * s, (19 + i * 1.7) * s, 0.35 * s, 0.1 * s, 5, c
    Next
    Box mm, 0, 10 * s, 7 * s, 0.6 * s, 9 * s, 6 * s, c, 0.45 : Tube mm, 2.4 * s, 3 * s, 13 * s, 2.4 * s, 3 * s, 17 * s, 1.7 * s, 2.1 * s, 10, RGB(50, 46, 48)
    Tube mm, -2.4 * s, 3 * s, 13 * s, -2.4 * s, 3 * s, 17 * s, 1.7 * s, 2.1 * s, 10, RGB(50, 46, 48)
    KitReset
End Sub

' A lattice pylon; cables sag to the point x2, y2, z2 of the next one.
Sub Pylon(x As Double, z As Double, x2 As Double, z2 As Double)
    Dim c As Integer = RGB(108, 100, 98) : Dim y As Double = HeightAt(x, z) - 0.5 : Dim y2 As Double = HeightAt(x2, z2) - 0.5 : Dim i, k, side As Integer
    Dim t, u, sag As Double
    For i = 0 To 3
        Tube mm, x + If(i And 1, 2.4, -2.4), y, z + If(i And 2, 2.4, -2.4), x + If(i And 1, 0.5, -0.5), y + 22, z + If(i And 2, 0.5, -0.5), 0.22, 0.14, 4, c
    Next
    For k = 1 To 4 : Box mm, x, y + k * 4.6, z, 5.2 - k * 0.85, 0.16, 5.2 - k * 0.85, c : Next
    Box mm, x, y + 21.5, z, 9, 0.35, 0.6, c
    If x2 = x AndAlso z2 = z Then Exit Sub
    For side = -1 To 1 Step 2
        For k = 0 To 5
            t = k / 6.0 : u = (k + 1) / 6.0 : sag = 16
            Tube mm, Mix(x, x2, t) + side * 4.2, Mix(y, y2, t) + 21.2 - sag * t * (1 - t), Mix(z, z2, t), Mix(x, x2, u) + side * 4.2, Mix(y, y2, u) + 21.2 - sag * u * (1 - u), Mix(z, z2, u), 0.07, 0.07, 3, RGB(40, 36, 36)
        Next
    Next
End Sub

' Broken walls and columns of an old outpost.
Sub Ruin(x As Double, z As Double)
    Dim i As Integer : Dim c As Integer = If(biome = B_ICE, RGB(150, 160, 176), If(biome = B_LAVA, RGB(86, 74, 72), RGB(196, 168, 134))) : Dim a, px, pz, tall As Double
    For i = 0 To 8
        a = i * 0.698 : px = x + CosR(a) * 9 : pz = z + SinR(a) * 9 : tall = RnR(1.5, 8) : KitPose px, HeightAt(px, pz) - 0.6, pz, RnR(-4, 4), -a * R2D + 90, RnR(-5, 5)
        If i Mod 3 = 0 Then
            Tube pm, 0, 0, 0, 0, tall + 2, 0, 0.9, 0.7, 8, c : Box pm, 0, tall + 2.2, 0, 2.2, 0.5, 2.2, c
        Else
            Box pm, 0, tall / 2, 0, 5.6, tall, 1.2, c, 0.96, 0.15 : Box pm, RnR(-1.5, 1.5), tall + 0.5, 0, RnR(1, 2.6), 1.2, 1.2, c, 0.6
        End If
        KitReset
    Next
End Sub

' A cluster of spikes: ice needles or glowing crystals.
Sub Spikes(m As Integer, x As Double, z As Double, s As Double, col As Integer, n As Integer)
    Dim i As Integer : Dim y As Double = HeightAt(x, z) - 0.4 : Dim a, lean, tall, bx, bz As Double
    For i = 0 To n - 1
        a = i * 2.4 + Rn() : lean = If(i = 0, 0.05, RnR(0.2, 0.55)) : tall = s * If(i = 0, 1.0, RnR(0.3, 0.75)) : bx = x + CosR(a) * s * 0.13 * i / n * 2
        bz = z + SinR(a) * s * 0.13 * i / n * 2
        Tube m, bx, y, bz, bx + CosR(a) * lean * tall * 0.45, y + tall * 0.45, bz + SinR(a) * lean * tall * 0.45, tall * 0.09, tall * 0.12, 5, col
        Tube m, bx + CosR(a) * lean * tall * 0.45, y + tall * 0.45, bz + SinR(a) * lean * tall * 0.45, bx + CosR(a) * lean * tall, y + tall, bz + SinR(a) * lean * tall, tall * 0.12, 0, 5, MixRGB(col, RGB(255, 255, 255), 0.35)
    Next
End Sub

' Hexagonal basalt columns in a tight group.
Sub Basalt(x As Double, z As Double, s As Double)
    Dim q, w As Integer : Dim px, pz, d, tall As Double : Dim top As Double = s * RnR(5, 11) : Dim r As Double = s * 0.62 : Dim skew As Double = RnR(-0.5, 0.5)
    For q = -3 To 3
        For w = Max(-3, -3 - q) To Min(3, 3 - q)
            px = x + r * 1.74 * (q + w * 0.5) : pz = z + r * 1.51 * w : d = Sqr((px - x) * (px - x) + (pz - z) * (pz - z)) / (r * 5.3)
            tall = top * (1 - d * d * 0.9 + skew * (px - x) / (r * 9)) * RnR(0.78, 1.0)
            If tall > s * 0.4 AndAlso Rn() > d * d * 0.35 Then Tube pm, px, HeightAt(px, pz) - 1, pz, px, HeightAt(x, z) + tall, pz, r * 1.02, r * 0.97, 6, MixRGB(RGB(66, 58, 62), RGB(134, 116, 108), Rn())
        Next
    Next
End Sub

' A free spot: off the building sites and the start, above the lake, not too close to the edge.
Function Spot(ByRef x As Double, ByRef z As Double, reach As Double, clear As Double) As Boolean
    Dim k, i As Integer
    For k = 0 To 7
        x = RnR(-reach, reach) : z = RnR(-reach, reach)
        Dim free As Boolean = x * x + z * z > (30 + clear) * (30 + clear) AndAlso (biome = B_DESERT Or HeightAt(x, z) > SEA + 0.6)
        For i = 0 To flN - 1
            If (x - flX(i)) * (x - flX(i)) + (z - flZ(i)) * (z - flZ(i)) < (flR(i) * 1.15 + clear) * (flR(i) * 1.15 + clear) Then free = False
        Next
        If free Then Return True
    Next
    Return False
End Function

' One region gets its share of every kind of scenery.
Sub Region(cell As Integer)
    Dim x0 As Double = -480 + (cell Mod RG) * 240 : Dim z0 As Double = -480 + (cell \ RG) * 240 : Dim i As Integer : Dim x, z, s As Double
    Dim few As Integer = If(tiny, 12, 1) : Dim rockC As Integer = If(biome = B_ICE, RGB(120, 134, 156), If(biome = B_LAVA, RGB(78, 68, 68), RGB(178, 112, 74)))
    For i = 0 To 95 \ few
        x = x0 + Rn() * 240 : z = z0 + Rn() * 240
        If Spot2(x, z) Then
            s = Rn()
            Rock x, HeightAt(x, z), z, 0.25 + s * s * s * 2.2, RnR(0.55, 1.0), MixRGB(rockC, If(biome = B_ICE, RGB(235, 242, 255), RGB(214, 156, 104)), If(biome = B_LAVA, 0.0, Rn() * 0.6)), 6
        End If
    Next
    For i = 0 To 5 \ few
        If Spot3(x0, z0, x, z) Then
            If biome = B_DESERT Then
                Rock x, HeightAt(x, z), z, RnR(3, 6), RnR(0.6, 1.1), rockC, 9 : Rock x + RnR(-6, 6), HeightAt(x, z), z + RnR(-6, 6), RnR(1.2, 2.6), 0.8, rockC, 7
            ElseIf biome = B_ICE Then
                Spikes pm, x, z, RnR(4, 13), RGB(84, 150, 214), 7
            Else
                Basalt x, z, RnR(0.9, 2.2)
            End If
        End If
    Next
    If biome <> B_DESERT AndAlso Spot3(x0, z0, x, z) Then
        KitGlow If(biome = B_ICE, G_CYAN, G_ORANGE) : Spikes gm, x, z, RnR(2.5, 5), RGB(255, 255, 255), 6
        KitReset
    End If
    If biome = B_DESERT AndAlso cell Mod 2 = 0 AndAlso Spot3(x0, z0, x, z) Then Butte x, z, RnR(7, 13), RnR(15, 30)
    If cell Mod 3 <> 0 AndAlso Spot3(x0, z0, x, z) Then Wreck x, z, RnR(0.9, 1.5)
End Sub

' Spot2 tests one given point, Spot3 finds one inside a region.
Function Spot2(x As Double, z As Double) As Boolean
    Dim i As Integer
    If biome <> B_DESERT AndAlso HeightAt(x, z) < SEA + 0.6 Then Return False
    For i = 0 To flN - 1
        If (x - flX(i)) * (x - flX(i)) + (z - flZ(i)) * (z - flZ(i)) < flR(i) * flR(i) Then Return False
    Next
    Return x * x + z * z > 400
End Function

Function Spot3(x0 As Double, z0 As Double, ByRef x As Double, ByRef z As Double) As Boolean
    Dim k As Integer
    For k = 0 To 7
        x = x0 + RnR(20, 220) : z = z0 + RnR(20, 220)
        If Spot2(x, z) AndAlso x * x + z * z > 2500 Then Return True
    Next
    Return False
End Function

' PropsBuild furnishes the land; the landmarks (ships, pylon line, ruins) come first.
Public Sub PropsBuild(seed As Integer)
    Dim c, i As Integer : Dim x, z, x2, z2 As Double
    PropsFree
    Reseed seed * 131 + 17 : Dim sm(15), mt(15), gl(15) As Integer
    For c = 0 To 15
        sm(c) = CreateMesh() : mt(c) = CreateMesh() : gl(c) = CreateMesh()
    Next
    pm = sm(0) : mm = mt(0) : gm = gl(0)
    For c = 0 To 15
        pm = sm(c) : mm = mt(c) : gm = gl(c) : Region c
    Next
    For i = 0 To If(tiny, 0, 2)
        If Spot(x, z, 330, 25) Then
            c = CInt(Int((x + 480) / 240)) + 4 * CInt(Int((z + 480) / 240)) : pm = sm(c) : mm = mt(c)
            If i = 0 Then Ship x, z, 1.3 Else Ruin x, z
        End If
    Next
    ' a line of pylons across the field
    Dim a As Double = Rn() * 6.283
    For i = 0 To If(tiny, 1, 8)
        x = CosR(a) * (i * 95 - 380) - SinR(a) * 70 : z = SinR(a) * (i * 95 - 380) + CosR(a) * 70 : x2 = x + CosR(a) * 95 : z2 = z + SinR(a) * 95
        c = CInt(Clamp(Int((x + 480) / 240), 0, 3)) + 4 * CInt(Clamp(Int((z + 480) / 240), 0, 3)) : mm = mt(c)
        If Spot2(x, z) Then
            If i = 8 Or Not Spot2(x2, z2) Then Pylon x, z, x, z Else Pylon x, z, x2, z2
        End If
    Next
    For c = 0 To 15
        EntityFlat sm(c), True : EntityPBR sm(c), If(biome = B_ICE, 0.15, 0.0), If(biome = B_ICE, 0.3, 0.9) : Hull mt(c), 0.45, 0.6
        KitPalette gl(c), If(biome = B_ICE, 1.6, 3.2) : stone(c) = sm(c) : metal(c) = mt(c) : shine(c) = gl(c)
    Next
End Sub
