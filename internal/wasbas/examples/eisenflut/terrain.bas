' EISENFLUT - terrain.bas: the land of a mission: baked colour and sun shadows, chunk meshes with detail textures,
' a far mountain ring out to 1,500 m, height queries, craters and the relief map. erode.bas shapes the heights.
Import state
Import maths
Import erode
Public Dim terP, terMs As Double ' progress 0-1 and milliseconds of calculation
Public Dim terStage As Integer ' 0 landscape, 1 erosion, 2 light, 3 meshes, 4 done
Public Dim terDrops As Integer ' simulated drops of water
Public Dim mapImg As Integer ' 256 x 256 map of the battlefield, north (-Z) on top
Public Dim nmX, nmZ As Double ' results of NormalAt
Public Dim nmY As Double = 1
Public Dim sunAz, sunEl As Double ' the key light of the mission; the shadows are baked for it
Dim vc(,) As Integer : Dim hs(,) As Single : Dim chunk(99), ringM(3) As Integer : Dim dirty(99) As Boolean : Dim phase, tsd, texBiome, dirtyN As Integer
Dim sunX, sunZ, sunRise As Double

Public Sub TerrainInit()
    mapImg = CreateImage(256, 256) : texBiome = -1 : Dim i As Integer : Dim a(15) As Integer
    Parallel For i = 0 To 15
        a(i) = i
    Next
End Sub

' TerSun picks the sun or moon of mission m: azimuth clockwise from north, elevation in degrees.
Public Sub TerSun(m As Integer)
    sunAz = If(m = 1, 75, If(m = 2, 292, If(m = 3, 215, If(m = 4, 325, If(m = 5, 255, If(m = 6, 40, 298))))))
    sunEl = If(m = 1, 21, If(m = 2, 10, If(m = 3, 15, If(m = 4, 30, If(m = 5, 11, If(m = 6, 34, 13)))))) : sunX = SinR(sunAz * D2R) : sunZ = -CosR(sunAz * D2R)
    sunRise = SinR(sunEl * D2R) / CosR(sunEl * D2R)
End Sub

' TerrainStart begins a new landscape for biome (state) with a seed; flat sites come from flN, flX, flZ, flR.
Public Sub TerrainStart(s As Integer)
    Dim k As Integer
    For k = 0 To 99
        If chunk(k) <> 0 Then FreeEntity chunk(k)
        chunk(k) = 0 : dirty(k) = False
    Next
    For k = 0 To 3
        If ringM(k) <> 0 Then FreeEntity ringM(k)
        ringM(k) = 0
    Next
    tsd = s : phase = 0 : terP = 0 : terStage = 0 : terDrops = 0 : terMs = 0 : dirtyN = 0 : TerSun mission
End Sub

' TerrainWork does the next slice and returns True when the land is ready to draw.
Public Function TerrainWork() As Boolean
    If terStage = 4 Then Return True
    Dim t0 As Double = Timer : Dim k As Integer
    If phase = 0 Then
        TerShape tsd
        If texBiome <> biome Then
            TerTextures
            texBiome = biome
        End If
        terStage = 1
    ElseIf phase <= 8 Then
        Dim per As Integer = If(tiny, 12, 520)
        If Not tiny Or phase <= 2 Then
            TerRain phase, per : terDrops += per * (tn \ 32 + 1) * (tn \ 32 + 1)
        End If
    ElseIf phase = 9 Then
        TerThermal
        TerThermal
        Flatten
        terStage = 2
    ElseIf phase = 10 Then
        Bake
        terStage = 3
    ElseIf phase <= 20 Then
        For k = 0 To 9 : chunk((phase - 11) * 10 + k) = BuildChunk((phase - 11) * 10 + k) : Next
    Else
        BuildRing
        MakeMap
        terStage = 4
    End If
    phase += 1 : terP = phase / 22.0 : terMs += (Timer - t0) * 1000
    Return terStage = 4
End Function

' Building sites become level, with a soft edge; on ice and lava they stay above the lake.
Sub Flatten()
    Dim s, i, j, i0, j0, n As Integer : Dim hc, r, x, z As Double
    For s = 0 To flN - 1
        r = flR(s) : x = flX(s) : z = flZ(s)
        hc = (HeightAt(x, z) * 2 + HeightAt(x - r / 2, z) + HeightAt(x + r / 2, z) + HeightAt(x, z - r / 2) + HeightAt(x, z + r / 2)) / 6
        If biome <> B_DESERT Then hc = Max(hc, SEA + 1.6)
        n = CInt(Int(r * 1.9 / tc)) + 1 : i0 = CInt((flX(s) + 480) / tc) : j0 = CInt((flZ(s) + 480) / tc)
        For j = CInt(Max(0, j0 - n)) To CInt(Min(tn, j0 + n))
            For i = CInt(Max(0, i0 - n)) To CInt(Min(tn, i0 + n))
                x = i * tc - 480 - flX(s) : z = j * tc - 480 - flZ(s) : hg(j, i) = CSng(Mix(hc, hg(j, i), Smooth(r, r * 1.85, Sqr(x * x + z * z))))
            Next
        Next
    Next
End Sub

' The colour of a point: strata on the slopes, rock against sand or snow, moisture and scorch. ao and lit are 0-1.
Public Function TerTint(x As Double, z As Double, h As Double, ny As Double, ao As Double, lit As Double) As Integer
    Dim r, g, b, s, t, band, n, m As Double : n = Noise2(x / 9.0, z / 9.0, 31) : m = Fbm(x / 75.0, z / 75.0, 41) : s = Smooth(0.07, 0.3, 1 - ny + (n - 0.5) * 0.07)
    band = Noise2((h + Noise2(x / 40, z / 40, 5) * 3) * 0.42, 0.5, 77)
    If biome = B_DESERT Then
        t = Smooth(0.42, 0.68, m) : r = Mix(232, 196, t) : g = Mix(184, 134, t) : b = Mix(122, 86, t)
        If s > 0 Then
            t = Noise2((h + n * 1.2) * 1.15, 3.5, 91) : r = Mix(r, Mix(128, 222, band) + (t - 0.5) * 60, s) : g = Mix(g, Mix(62, 148, band) + (t - 0.5) * 42, s)
            b = Mix(b, Mix(42, 96, band) + (t - 0.5) * 30, s)
        End If
        t = Smooth(10, 24, h) * (1 - s) * 0.55 : r = Mix(r, 176, t) : g = Mix(g, 112, t) : b = Mix(b, 76, t)
    ElseIf biome = B_ICE Then
        t = Smooth(0.55, 0.75, Noise2(x / 33, z / 33, 12)) * 0.6 : r = Mix(226 + 24 * m - 46 * t, Mix(62, 132, band), s)
        g = Mix(234 + 20 * m - 22 * t, Mix(92, 176, band), s) : b = Mix(250, Mix(128, 214, band), s) : t = 1 - Smooth(SEA - 0.5, SEA + 2.5, h) : r = Mix(r, 70, t)
        g = Mix(g, 130, t) : b = Mix(b, 170, t)
    Else
        r = 66 + 34 * m + 18 * n : g = 56 + 30 * m + 16 * n : b = 56 + 27 * m + 16 * n : r = Mix(r, Mix(30, 92, band), s) : g = Mix(g, Mix(26, 66, band), s)
        b = Mix(b, Mix(30, 62, band), s) : t = Smooth(0.56, 0.72, Fbm(x / 45, z / 45, 19)) * (1 - s) : r = Mix(r, 128, t) : g = Mix(g, 114, t) : b = Mix(b, 108, t)
        t = 1 - Smooth(SEA, SEA + 4.5, h) : r = Mix(r, 255, t) : g = Mix(g, 86, t * t) : b = Mix(b, 20, t)
    End If
    t = (0.42 + 0.58 * ao) * (0.94 + 0.12 * n) : s = 1 - lit : Dim ice As Boolean = biome = B_ICE
    Return RGB(CInt(Min(255.0, r * t * (1 - s * If(ice, 0.5, 0.42)))), CInt(Min(255.0, g * t * (1 - s * If(ice, 0.34, 0.46)))), CInt(Min(255.0, b * t * (1 - s * If(ice, 0.12, 0.4)))))
End Function

' Ambient occlusion and soft sun shadows into the vertex colours, on all cores. Workers only get a half-resolution
' height field; each row of vc carries the exact heights in (millimetres) and takes the colours out.
Sub Bake()
    ReDim vc(tn, tn) : ReDim hs(tn \ 2, tn \ 2) : Dim i, j As Integer
    For j = 0 To tn
        For i = 0 To tn
            vc(j, i) = CInt(hg(j, i) * 1000)
            If (i Or j) Mod 2 = 0 Then hs(j \ 2, i \ 2) = hg(j, i)
        Next
    Next
    Dim far As Integer = If(tiny, 6, 60)
    Parallel For j = 0 To tn
        Dim i2, k, q As Integer : Dim x, z, h, ao, lit, d, ry, gx, gz, e As Double
        For i2 = 0 To tn
            x = i2 * tc - 480 : z = j * tc - 480 : h = vc(j, i2) / 1000.0 : e = Coarse(x, z) : ao = 0
            For k = 0 To 7
                d = If(k < 4, 7.0, 22.0) : q = k And 3
                ao += Clamp((Coarse(x + If(q = 0, d, If(q = 1, -d, 0.0)), z + If(q = 2, d, If(q = 3, -d, 0.0))) - e) / d, -0.25, 1)
            Next
            lit = 1 : d = 5
            For k = 1 To far
                ry = h + 1 + d * sunRise
                If ry > 95 Or lit <= 0 Then Exit For
                lit = Min(lit, 0.5 + (ry - Coarse(x + sunX * d, z + sunZ * d)) / (d * 0.05)) : d += 4 + d * 0.035
            Next
            gx = Coarse(x + 4, z) - Coarse(x - 4, z) : gz = Coarse(x, z + 4) - Coarse(x, z - 4)
            vc(j, i2) = TerTint(x, z, h, 8 / Sqr(gx * gx + gz * gz + 64), Clamp(1 - ao * 0.22, 0, 1), Clamp(lit, 0, 1))
        Next
    Next
    ReDim hs(0, 0)
End Sub

' Height on the half-resolution copy.
Function Coarse(x As Double, z As Double) As Double
    Dim m As Integer = tn \ 2 : Dim fx As Double = Clamp((x + 480) / (2 * tc), 0, m - 0.001) : Dim fz As Double = Clamp((z + 480) / (2 * tc), 0, m - 0.001)
    Dim i As Integer = CInt(Int(fx)) : Dim j As Integer = CInt(Int(fz)) : fx -= i : fz -= j
    Return (hs(j, i) * (1 - fx) + hs(j, i + 1) * fx) * (1 - fz) + (hs(j + 1, i) * (1 - fx) + hs(j + 1, i + 1) * fx) * fz
End Function

' One chunk of 32 x 32 cells plus a sunken rim of one cell: the rim gives the border its true normals.
Function BuildChunk(k As Integer) As Integer
    Dim m, i, j, v, n, w, i0, i1, j0, j1 As Integer : Dim x, z, drop As Double : Dim cs As Integer = tn \ 10 : Dim cx As Integer = (k Mod 10) * cs
    Dim cz As Integer = (k \ 10) * cs : Dim cw As Integer = If(k Mod 10 = 9, tn - cx, cs) : Dim ch As Integer = If(k \ 10 = 9, tn - cz, cs) : i0 = CInt(Max(0, cx - 1))
    i1 = CInt(Min(tn, cx + cw + 1)) : j0 = CInt(Max(0, cz - 1)) : j1 = CInt(Min(tn, cz + ch + 1)) : w = i1 - i0 + 1 : m = CreateMesh()
    For j = j0 To j1
        z = j * tc - 480
        For i = i0 To i1
            x = i * tc - 480 : drop = If(i < cx Or i > cx + cw Or j < cz Or j > cz + ch, 0.03, 0.0) : v = AddVertex(m, x, hg(j, i) - drop, z, x / 24.0, -z / 24.0)
            VertexColor m, v, vc(j, i)
        Next
    Next
    For j = 0 To j1 - j0 - 1
        For i = 0 To w - 2
            n = j * w + i : AddTriangle m, n, n + w, n + 1 : AddTriangle m, n + 1, n + w, n + w + 1
        Next
    Next
    Skin m
    Return m
End Function

Sub Skin(m As Integer)
    EntityTexture m, surfG, "color" : EntityTexture m, surfN, "normal"
    If biome = B_LAVA Then
        EntityTexture m, surfE, "emissive" : EntityEmissive m, RGB(255, 120, 30), 1.7
    End If
    EntityPBR m, 0, If(biome = B_ICE, 0.62, If(biome = B_LAVA, 0.78, 0.93))
End Sub

' Far mountains: square loops from the edge of the field out to 1,500 m, coarser with distance.
Sub BuildRing()
    Dim side, k, i, n, v, m, a, b, stride, prevStart, prevN, start As Integer : Dim e, t, h, far, half, px, pz As Double
    For side = 0 To 3
        m = CreateMesh() : prevN = 0 : v = 0
        For k = 0 To 11
            e = If(k = 0, -tc, If(k < 5, If(k = 1, 0, If(k = 2, 14, If(k = 3, 34, 75))), If(k < 8, If(k = 5, 130, If(k = 6, 210, 310)), If(k = 8, 450, If(k = 9, 600, If(k = 10, 820, 1050))))))
            n = If(k < 2, tn, tn \ 2) : half = 480 + e : start = v
            For i = 0 To n
                t = -half + 2 * half * i / n : px = If(side = 0, t, If(side = 1, half, If(side = 2, -t, -half)))
                pz = If(side = 0, -half, If(side = 1, t, If(side = 2, half, -t))) : h = HeightAt(px, pz) - If(k = 0, 0.08, 0.0)
                If k > 1 Then
                    far = TerRaw(px, pz) + Smooth(40, 500, e) * (Fbm(px / 210, pz / 210, 61) * 150 - 60 + (1 - Abs(2 * Noise2(px / 170, pz / 170, 63) - 1)) * 55) - Smooth(600, 1050, e) * 30 + Smooth(75, 300, e) * (1 - Smooth(350, 700, e)) * (Noise2(px / 30, pz / 30, 65) - 0.5) * 16
                    h = Mix(h, far, Smooth(0, 90, e))
                End If
                a = AddVertex(m, px, h, pz, px / 24.0, -pz / 24.0) : VertexColor m, a, TerTint(px, pz, h, If(k < 2, 0.97, 0.93 - 0.3 * Noise2(px / 60, pz / 60, 8)), 1, 1)
                v += 1
            Next
            If prevN > 0 Then
                stride = prevN \ n
                For i = 0 To n - 1
                    a = prevStart + i * stride : b = start + i : AddTriangle m, a, a + 1, b : AddTriangle m, a + 1, b + 1, b
                    If stride = 2 Then AddTriangle m, a + 1, a + 2, b + 1
                Next
            End If
            prevStart = start : prevN = n
        Next
        Skin m : EntityShadow m, False, False : ringM(side) = m
    Next
End Sub

' HeightAt is bilinear on the very triangles of the meshes, clamped at the border.
Public Function HeightAt(x As Double, z As Double) As Double
    Dim fx As Double = Clamp((x + 480) / tc, 0, tn - 0.001) : Dim fz As Double = Clamp((z + 480) / tc, 0, tn - 0.001) : Dim i As Integer = CInt(Int(fx))
    Dim j As Integer = CInt(Int(fz)) : fx -= i : fz -= j
    If fx + fz < 1 Then Return hg(j, i) + (hg(j, i + 1) - hg(j, i)) * fx + (hg(j + 1, i) - hg(j, i)) * fz
    Return hg(j + 1, i + 1) + (hg(j + 1, i) - hg(j + 1, i + 1)) * (1 - fx) + (hg(j, i + 1) - hg(j + 1, i + 1)) * (1 - fz)
End Function

Public Sub NormalAt(x As Double, z As Double)
    nmX = HeightAt(x - 1.5, z) - HeightAt(x + 1.5, z) : nmZ = HeightAt(x, z - 1.5) - HeightAt(x, z + 1.5) : Dim l As Double = 1 / Sqr(nmX * nmX + nmZ * nmZ + 9)
    nmX *= l : nmZ *= l : nmY = 3 * l
End Sub

' RayGround is the distance from a point along a unit direction to the ground, or -1 beyond maxD.
Public Function RayGround(x As Double, y As Double, z As Double, dx As Double, dy As Double, dz As Double, maxD As Double) As Double
    Dim d, s, last As Double : Dim k As Integer
    Do While d < maxD
        s = y + dy * d - HeightAt(x + dx * d, z + dz * d)
        If s < 0 Then
            For k = 1 To 6
                s = (last + d) / 2
                If y + dy * s < HeightAt(x + dx * s, z + dz * s) Then d = s Else last = s
            Next
            Return d
        End If
        last = d : d += Max(1.6, s * 0.55)
    Loop
    Return -1
End Function

' Crater digs a bowl of radius r and depth deep with a raised rim, scorches it and queues its chunks.
Public Sub Crater(x As Double, z As Double, r As Double, deep As Double)
    Dim i, j, i0, i1, j0, j1 As Integer : Dim d, h, px, pz As Double : i0 = CInt(Max(0, Int((x - r * 1.7 + 480) / tc)))
    i1 = CInt(Min(tn, Int((x + r * 1.7 + 480) / tc) + 1)) : j0 = CInt(Max(0, Int((z - r * 1.7 + 480) / tc))) : j1 = CInt(Min(tn, Int((z + r * 1.7 + 480) / tc) + 1))
    For j = j0 To j1
        For i = i0 To i1
            px = i * tc - 480 - x : pz = j * tc - 480 - z : d = Sqr(px * px + pz * pz) / r
            If d >= 1.7 Then Continue For
            h = hg(j, i) : h += If(d < 1, -deep * (1 - d * d) + deep * 0.45 * d * d, deep * 0.45 * (1.7 - d) * (1.7 - d) / 0.49) : hg(j, i) = CSng(Max(-12.0, h))
            vc(j, i) = MixRGB(vc(j, i), If(d < 0.45 AndAlso biome = B_LAVA, RGB(150, 50, 16), RGB(48, 36, 30)), Clamp(1.5 - d - 0.4 * Hash2(i, j, 3), 0, 0.72))
        Next
    Next
    Dim cs As Integer = tn \ 10
    For j = CInt(Max(0, (j0 - 2) \ cs)) To CInt(Min(9, (j1 + 1) \ cs))
        For i = CInt(Max(0, (i0 - 2) \ cs)) To CInt(Min(9, (i1 + 1) \ cs))
            If Not dirty(j * 10 + i) Then dirtyN += 1
            dirty(j * 10 + i) = True
        Next
    Next
End Sub

' CraterStep rebuilds at most two queued chunks per frame.
Public Sub CraterStep()
    If dirtyN = 0 Then Exit Sub
    Dim k, done, m As Integer
    For k = 0 To 99
        If dirty(k) Then
            dirty(k) = False : dirtyN -= 1 : m = BuildChunk(k) : FreeEntity chunk(k) : chunk(k) = m
            done += 1
            If done = 2 Then Exit Sub
        End If
    Next
End Sub

' The relief map for radar and briefing: biome colours, hill shading from the north-west and contour lines.
Sub MakeMap()
    Dim i, j, c, level As Integer : Dim x, z, h, shade As Double : Dim st As Integer = If(tiny, 32, 1)
    For j = 0 To 255 Step st
        z = j * 3.75 - 478
        For i = 0 To 255 Step st
            x = i * 3.75 - 478 : h = HeightAt(x, z) : shade = Clamp(1 + (h - HeightAt(x - 3.75, z - 3.75)) * 0.11, 0.42, 1.45) : c = TerTint(x, z, h, 0.97, 1, 1)
            If biome = B_DESERT Then c = MixRGB(c, RGB(96, 48, 30), Smooth(-6, 26, h) * 0.55)
            If biome = B_ICE Then c = MixRGB(c, RGB(40, 66, 110), 0.55 - Smooth(-6, 30, h) * 0.55)
            level = CInt(Int(h / 7))
            If level <> CInt(Int(HeightAt(x + 3.75, z) / 7)) Or level <> CInt(Int(HeightAt(x, z + 3.75) / 7)) Then shade *= 0.66
            c = RGB(CInt(Min(255.0, ((c \ 65536) And 255) * shade)), CInt(Min(255.0, ((c \ 256) And 255) * shade)), CInt(Min(255.0, (c And 255) * shade)))
            If biome <> B_DESERT AndAlso h < SEA Then c = If(biome = B_ICE, RGB(96, 188, 226), MixRGB(RGB(255, 96, 12), RGB(255, 200, 60), Noise2(x / 12, z / 12, 2)))
            SetPixel mapImg, i, j, c
        Next
    Next
End Sub
