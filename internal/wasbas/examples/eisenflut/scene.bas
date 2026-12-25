' EISENFLUT - scene.bas: sky, sun or moon, haze, exposure and the life of each mission: scenery, the frozen lake or
' the flowing lava, sandstorm, snow, stars and aurora, the volcano with its smoke, embers and lightning.
Import state
Import maths
Import kit
Import erode
Import terrain
Import props
Public Dim seaY As Double = -999 ' level of the lake or the lava
Const PUFFS = 22 : Dim sun, hemi, orb, low, high, wall1, wall2, stars, volcano, bolt, crater As Integer : Dim dust, embers As Integer
Dim aur(2), puff(PUFFS - 1) As Integer : Dim texA, texP, texS, texW, texL, texC As Integer
Dim sc As Integer ' the running mission
Dim sunI, flashT, nextBolt, expo, vx, vz, ce, carry(513) As Double

' Free everything that belongs to the previous mission.
Sub Clean()
    Dim i As Integer : Dim e(10) As Integer
    e(0) = orb : e(1) = low : e(2) = high : e(3) = wall1 : e(4) = wall2 : e(5) = stars : e(6) = volcano : e(7) = bolt : e(8) = dust : e(9) = embers : e(10) = crater
    For i = 0 To 10
        If e(i) <> 0 Then FreeEntity e(i)
    Next
    orb = 0 : low = 0 : high = 0 : wall1 = 0 : wall2 = 0 : stars = 0 : volcano = 0 : bolt = 0 : dust = 0 : embers = 0 : crater = 0
    For i = 0 To 2
        If aur(i) <> 0 Then FreeEntity aur(i)
        aur(i) = 0
    Next
    For i = 0 To PUFFS - 1
        If puff(i) <> 0 Then FreeEntity puff(i)
        puff(i) = 0
    Next
End Sub

' The glowing sun or the moon far away in the direction of the key light.
Sub MakeOrb(col As Integer, power As Double, size As Double)
    orb = CreateSphere(24) : ScaleEntity orb, size, size, size : EntityColor orb, 0 : EntityEmissive orb, col, power : EntityShadow orb, False, False
End Sub

' SceneStart lights and furnishes mission 1-6 (0: the title landscape). Call it after the land is ready.
Public Sub SceneStart(m As Integer)

    If sun = 0 Then
        sun = CreateLight("directional") : hemi = CreateLight("hemisphere")
        MakeTextures
    End If
    Clean
    sc = m : TerSun m : flashT = 0
    nextBolt = 2 : seaY = If(biome = B_DESERT, -999.0, SEA) : LightShadow sun, quality > 0, 2048, 110 : WorldShadows quality > 0 : expo = 1 : Dim lc As Integer = RGB(255, 236, 214)
    sunI = 3.8 : Dim hs As Integer = RGB(150, 170, 200) : Dim hg0 As Integer = RGB(120, 90, 66) : Dim hi As Double = 0.45 : Bloom 0.55, 0.45, 0.92
    Select Case m
        Case 0
            lc = RGB(255, 186, 120) : sunI = 4.4 : WorldSun sunEl, sunAz, 6 : WorldEnvironment 0.55 : WorldFogDensity RGB(206, 150, 112), 0.0015 : Bloom 0.7, 0.55, 0.9
        Case 1
            WorldSun sunEl, sunAz, 2.5 : WorldEnvironment 0.6 : WorldFogDensity RGB(196, 186, 178), 0.0011
        Case 2
            lc = RGB(255, 146, 82) : sunI = 3.4 : WorldSky RGB(86, 56, 70), RGB(186, 108, 66), RGB(120, 72, 46) : WorldEnvironment 0.75
            WorldFogDensity RGB(186, 108, 66), 0.0036 : MakeOrb RGB(255, 188, 110), 30, 30 : hs = RGB(196, 130, 96) : hi = 0.5
        Case 3
            lc = RGB(255, 240, 218) : sunI = 4.2 : WorldSky RGB(40, 100, 190), RGB(176, 208, 240), RGB(150, 172, 204) : WorldEnvironment 0.62
            WorldFogDensity RGB(176, 208, 240), 0.0009 : MakeOrb RGB(255, 248, 232), 9, 34 : hs = RGB(120, 160, 230) : hg0 = RGB(160, 176, 200) : hi = 0.2 : expo = 0.95
        Case 4
            lc = RGB(140, 180, 255) : sunI = 1.9 : WorldSky RGB(2, 5, 18), RGB(22, 46, 74), RGB(8, 14, 24) : WorldEnvironment 0.9
            WorldFogDensity RGB(22, 46, 74), 0.0011 : MakeOrb RGB(196, 216, 255), 2.2, 26 : hs = RGB(60, 110, 170) : hg0 = RGB(30, 60, 70) : hi = 0.9 : expo = 1.15 : Bloom 0.85, 0.55, 0.8
            NightSky
        Case 5
            lc = RGB(255, 170, 110) : sunI = 3.6 : WorldSky RGB(30, 28, 60), RGB(170, 86, 58), RGB(50, 26, 24) : WorldEnvironment 0.8
            WorldFogDensity RGB(120, 62, 50), 0.0016 : MakeOrb RGB(255, 120, 60), 14, 44 : hs = RGB(110, 120, 200) : hg0 = RGB(200, 90, 40) : hi = 0.9 : Bloom 0.85, 0.55, 0.85
        Case Else
            lc = RGB(150, 172, 240) : sunI = 2.6 : WorldSky RGB(16, 15, 34), RGB(150, 62, 38), RGB(44, 18, 14) : WorldEnvironment 1.1
            WorldFogDensity RGB(112, 50, 38), 0.0012 : hs = RGB(110, 104, 170) : hg0 = RGB(255, 96, 28) : hi = 1.5 : expo = 1.25 : Bloom 0.8, 0.55, 0.9
    End Select
    LightColor sun, lc, sunI : LightColor hemi, hs, hi, hg0 : RotateEntity sun, -sunEl, 180 - sunAz, 0 : WorldExposure expo : expoBase = expo : PropsBuild m
    If biome = B_ICE Then Lake
    If biome = B_LAVA Then
        Lava : MakeVolcano
    End If
    If m = 2 Then wall1 = Curtain(210, 55, 0.5) : wall2 = Curtain(340, 150, 0.75)
    If biome = B_ICE Then dust = Particles(1500, RGB(210, 228, 255), RGB(130, 150, 190), 0.09)
    If m = 2 Then dust = Particles(2600, RGB(150, 92, 50), RGB(80, 46, 28), 0.12)
    If biome = B_LAVA Then embers = Particles(1800, RGB(255, 170, 60), RGB(200, 30, 0), 0.2)
    SceneStep
End Sub

Function Particles(n As Integer, c0 As Integer, c1 As Integer, size As Double) As Integer
    Dim e As Integer = CreateEmitter(If(tiny, 16, n)) : EmitterLook e, c0, c1, size, size * 0.5 : Return e
End Function

' The frozen lake: a glossy plane with thin white cracks.
Sub Lake()
    low = CreatePlane() : ScaleEntity low, 1600, 1, 1600 : PositionEntity low, 0, SEA, 0 : EntityTexture low, texC, "color" : EntityPBR low, 0.25, 0.07 : TextureRepeat texC, 23, 23
End Sub

' Lava: a bright flowing layer below a drifting crust with holes.
Sub Lava()
    low = CreatePlane() : ScaleEntity low, 2400, 1, 2400 : EntityColor low, 0 : EntityTexture low, texL, "emissive" : EntityEmissive low, RGB(255, 255, 255), 1.5 : EntityPBR low, 0, 1
    TextureRepeat texL, 60, 60 : high = CreatePlane() : ScaleEntity high, 2400, 1, 2400 : EntityTexture high, texW, "color" : EntityPBR high, 0, 1
    EntityShadow high, False, True : TextureRepeat texW, 45, 45 : EntityAlpha high, 0.99
End Sub

' The volcano far off: a ragged cone with glowing gullies, a burning crater and a smoke column.
Sub MakeVolcano()
    Dim i, k, v, n As Integer : Dim a, r, h, hot As Double : volcano = CreateMesh() : n = 40
    For k = 0 To 10
        For i = 0 To n
            a = i * 6.2832 / n : h = k / 10.0 : r = (360 * (1 - h) * (1 - h) + 62) * (0.85 + 0.3 * Noise2((i Mod n) * 0.7, k * 0.6, 3))
            v = AddVertex(volcano, CosR(a) * r, h * 250 - 10 + 20 * Noise2((i Mod n) * 0.9, k, 8) * h, -SinR(a) * r, i, k)
            hot = Smooth(0.62, 0.8, Noise2((i Mod n) * 0.55, k * 0.12, 21)) * Smooth(0.2, 0.9, h) : VertexColor volcano, v, MixRGB(RGB(40, 30, 32), RGB(255, 80, 10), If(k = 10, 1.0, hot))
        Next
    Next
    For k = 0 To 9
        For i = 0 To n - 1 : v = k * (n + 1) + i : Quad volcano, v, v + 1, v + n + 2, v + n + 1 : Next
    Next
    EntityFlat volcano, True : EntityPBR volcano, 0, 0.9 : EntityShadow volcano, False, False : vx = If(sc = 6, -430.0, 520.0) : vz = If(sc = 6, -760.0, -640.0)
    PositionEntity volcano, vx, -8, vz : crater = CreateCylinder(20) : ScaleEntity crater, 112, 3, 112 : EntityColor crater, 0
    EntityEmissive crater, RGB(255, 110, 24), 9 : PositionEntity crater, vx, 236, vz
    For i = 0 To PUFFS - 1
        puff(i) = CreatePlane() : EntityTexture puff(i), texP, "color" : EntityColor puff(i), If(i < 4, RGB(160, 76, 44), RGB(52, 40, 44)) : EntityPBR puff(i), 0, 1
        EntityShadow puff(i), False, False : EntityAlpha puff(i), 0.72
    Next
End Sub

' One curved curtain of dust for the sand storm that wanders round the battlefield.
Function Curtain(r As Double, tall As Double, alpha As Double) As Integer
    Dim m, i, v As Integer : Dim a, h As Double : m = CreateMesh()
    For i = 0 To 48
        a = i * 6.2832 / 48 * 0.62 : h = tall * (0.7 + 0.5 * Noise2(i * 0.3, r, 2)) * Smooth(0, 8, Min(i, 48 - i))
        v = AddVertex(m, CosR(a) * r, -12, -SinR(a) * r, i / 6.0, 0.02) : v = AddVertex(m, CosR(a) * r, h, -SinR(a) * r, i / 6.0, 0.98)
        If i > 0 Then
            AddTriangle m, v - 3, v - 2, v - 1 : AddTriangle m, v - 2, v, v - 1
        End If
    Next
    EntityTexture m, texS, "color" : EntityColor m, RGB(164, 94, 58) : EntityPBR m, 0, 1 : EntityAlpha m, alpha : EntityShadow m, False, False
    Return m
End Function

' Stars for the polar night.
Sub NightSky()
    Dim i, c As Integer : Dim a, e, r As Double : stars = CreatePoints(2.0)
    For i = 1 To If(tiny, 20, 1400)
        a = Rn() * 6.2832 : e = 0.06 + 1.45 * Rn() * Rn() : r = 620 : c = CInt(80 + 175 * Rn() * Rn())
        AddPoint stars, CosR(a) * CosR(e) * r, SinR(e) * r, SinR(a) * CosR(e) * r, RGB(c, c, CInt(Min(255.0, c * 1.2)))
    Next
End Sub

' A waving band of northern light, built anew every frame.
Sub Aurora(k As Integer)
    Dim m, i, v As Integer : Dim a, r, y, w, tall As Double : m = CreateMesh()
    For i = 0 To 60
        w = i / 60.0 : a = 0.4 + k * 1.9 + w * 2.4 : r = 560 + k * 30 + 70 * SinR(w * 11 + rt * 0.23 + k) + 28 * SinR(w * 29 - rt * 0.41)
        y = 90 + k * 40 + 34 * SinR(w * 7 + rt * 0.3 + k * 2) : tall = (90 + 80 * Noise2(w * 14 + rt * 0.15, k, 5)) * Smooth(0, 0.18, Min(w, 1 - w))
        v = AddVertex(m, CosR(a) * r, y, -SinR(a) * r, w * 6 + rt * 0.016, 0.02) : v = AddVertex(m, CosR(a) * r * 0.93, y + tall, -SinR(a) * r * 0.93, w * 6 + rt * 0.016, 0.98)
        If i > 0 Then
            AddTriangle m, v - 3, v - 2, v - 1 : AddTriangle m, v - 2, v, v - 1
        End If
    Next
    EntityTexture m, texA, "color" : EntityTexture m, texA, "emissive" : EntityEmissive m, RGB(255, 255, 255), 1.9 : EntityColor m, 0 : EntityAlpha m, 0.7
    EntityShadow m, False, False : PositionEntity m, camX, 0, camZ
    If aur(k) <> 0 Then FreeEntity aur(k)
    aur(k) = m
End Sub

' SceneStep keeps the shadows, the weather and the far scenery around the player.
Public Sub SceneStep()
    Dim i As Integer : Dim x, z, t, a, b, az, el, s, du, dw As Double
    ' the shadow map follows the view in whole texels, so the shadow edges do not swim
    x = camX + fX * 40 : z = camZ + fZ * 40 : az = sunAz * D2R : el = sunEl * D2R : s = 220.0 / 2048 : a = x * CosR(az) + z * SinR(az)
    b = (z * CosR(az) - x * SinR(az)) * SinR(el) : du = Int(a / s + 0.5) * s - a : dw = (Int(b / s + 0.5) * s - b) / Max(0.15, SinR(el))
    PositionEntity sun, x + du * CosR(az) - dw * SinR(az), plY, z + du * SinR(az) + dw * CosR(az)
    If orb <> 0 Then PositionEntity orb, camX + SinR(az) * CosR(el) * 800, camY + SinR(el) * 800, camZ - CosR(az) * CosR(el) * 800
    If stars <> 0 Then PositionEntity stars, camX, 0, camZ
    If wall1 <> 0 Then
        PositionEntity wall1, plX, 0, plZ : RotateEntity wall1, 0, 75 + 10 * SinR(rt * 0.07) + rt * 0.6, 0 : PositionEntity wall2, plX * 0.5, 0, plZ * 0.5
        RotateEntity wall2, 0, 40 - rt * 0.35, 0
    End If
    If aur(0) <> 0 Or sc = 4 Then
        For i = 0 To 2 : Aurora i : Next
    End If
    If high <> 0 Then
        PositionEntity low, SinR(rt * 0.11) * 5, SEA - 0.12, rt * 0.7 - Int(rt * 0.7 / 40) * 40
        PositionEntity high, rt * 1.1 - Int(rt * 1.1 / 53.333) * 53.333, SEA + 0.05 + 0.05 * SinR(rt * 1.3), SinR(rt * 0.2) * 3
        For i = 0 To PUFFS - 1
            t = rt * 0.022 + i * 1.0 / PUFFS : t -= Int(t) : x = vx - t * t * 330 + 30 * SinR(i * 2.4) : z = vz + t * 60 + 30 * CosR(i * 2.4) : s = 90 + t * 330
            PositionEntity puff(i), x, 250 + t * 330, z : ScaleEntity puff(i), s, 1, s : RotateEntity puff(i), 90, YawTo(camX - x, camZ - z) + 180, i * 77
        Next
    End If
    If dust <> 0 Then
        a = If(sc = 2, 1.0, 0.0) : EmitterRate dust, 0, If(sc = 2, 1.6, 4.0) : EmitterMotion dust, If(sc = 2, 3.0, 0.6), 80, a * 9, If(sc = 2, 0.0, -0.5), a * 3
        For i = 1 To If(sc = 2, 14, 5)
            x = plX + RnR(-40, 40) - a * 14 : z = plZ + RnR(-40, 40) : PositionEntity dust, x, HeightAt(x, z) + RnR(0.3, If(sc = 2, 6.0, 16.0)), z : EmitBurst dust, If(sc = 2, 4, 1)
        Next
    End If
    If embers <> 0 Then
        EmitterRate embers, 0, 3.5 : EmitterMotion embers, 2.5, 60, 1.2, 0.6, 0.4
        For i = 1 To 6 : x = plX + RnR(-55, 55) : z = plZ + RnR(-55, 55) : PositionEntity embers, x, Max(HeightAt(x, z), SEA) + RnR(0, 9), z : EmitBurst embers, 1 : Next
        PositionEntity embers, vx, 250, vz : EmitBurst embers, 3
    End If
    If sc = 6 Then Lightning
End Sub

' Lightning: a double flash of the key light every few seconds.
Sub Lightning()
    nextBolt -= rdt
    If nextBolt < 0 Then
        flashT = 0.45 : nextBolt = RnR(2.5, 7)
    End If
    If flashT <= 0 Then
        If bolt <> 0 Then HideEntity bolt
        Exit Sub
    End If
    If flashT = 0.45 Then Strike
    flashT -= rdt : Dim f As Double = If(flashT > 0.32 Or (flashT > 0.1 And flashT < 0.24), 1.0, 0.0)
    LightColor sun, MixRGB(RGB(120, 140, 210), RGB(220, 230, 255), f), sunI + f * 9 : WorldExposure expo + f * 0.35
End Sub

' A jagged bolt from the clouds, somewhere on the horizon.
Sub Strike()
    Dim i As Integer : Dim a As Double = Rn() * 6.2832 : Dim x As Double = camX + CosR(a) * 520 : Dim z As Double = camZ + SinR(a) * 520 : Dim y As Double = 330
    Dim nx, nz As Double : Dim m As Integer = CreateMesh()
    For i = 1 To 14
        nx = x + RnR(-22, 22) : nz = z + RnR(-22, 22) : Tube m, x, y, z, nx, y - 25, nz, 1.3, 1.3, 3, RGB(255, 255, 255)
        If i Mod 4 = 0 Then Tube m, nx, y - 25, nz, nx + RnR(-60, 60), y - 75, nz + RnR(-60, 60), 0.8, 0.1, 3, RGB(255, 255, 255)
        x = nx : z = nz : y -= 25
    Next
    EntityColor m, 0 : EntityEmissive m, RGB(190, 205, 255), 60 : EntityShadow m, False, False
    If bolt <> 0 Then FreeEntity bolt
    bolt = m
End Sub

' SceneGust is the wind on a point, for smoke and dust.
Public Function SceneGust() As Double
    Return If(sc = 2, 9.0, If(sc = 6, 6.0, 2.0)) * (1 + 0.35 * SinR(rt * 0.7))
End Function

' Error diffusion with a jittered threshold turns coverage into one-pixel grain, which mip filtering melts into
' true partial alpha. Call it for x = 0 upwards, row by row.
Sub Grain(im As Integer, x As Integer, y As Integer, p As Double, col As Integer)
    If x = 0 Then ce = 0
    p += ce + carry(x + 1) : Dim hit As Boolean = p > 0.42 + 0.16 * Hash2(x, y, 7) : Dim e As Double = If(hit, p - 1, p) : SetPixel im, x, y, If(hit, col, -1)
    carry(x + 1) = e * 0.32 : carry(x) += e * 0.2 : ce = e * 0.44
End Sub

' Smooth tiling noise in 0..1 from two crossed waves.
Function Wave(u As Double, v As Double) As Double
    Return 0.5 + 0.5 * SinR(u + 1.6 * SinR(v)) * SinR(v + 1.3 * SinR(u + 1))
End Function

' The aurora curtain, the dust puff, the storm veil, the lava, its crust and the lake ice.
Sub MakeTextures()
    Dim im, x, y, c, w, h As Integer : Dim u, v, t, d, f, g, a As Double : Dim q As Integer = If(tiny, 16, 128) : w = If(tiny, 32, 512) : h = w \ 2 : im = CreateImage(w, h)
    For y = 0 To h - 1
        For x = 0 To w - 1
            ' long rays (tiling round a circle), a bright lower rim and no hard top edge
            a = x * 6.2832 / w : t = Noise2(10 + CosR(a) * 9, 10 + SinR(a) * 9, 9) * 0.6 + Noise2(10 + CosR(a) * 3, 10 + SinR(a) * 3, 4) * 0.55
            v = 1 - y / (h - 1.0) : f = v - 0.08 * Noise2(10 + CosR(a) * 3, 10 + SinR(a) * 3, 6)
            d = Smooth(0.0, 0.06, f) * ((1 - Smooth(0.1, 0.55 + t * 0.4, f)) * (0.12 + Smooth(0.38, 0.82, t)) + 0.55 * (1 - Smooth(0.05, 0.22, f)))
            c = MixRGB(MixRGB(RGB(60, 255, 140), RGB(40, 180, 255), v * 2.2), RGB(180, 60, 255), v * 2.2 - 0.8) : Grain im, x, y, Clamp(d * 2.4, 0, 1), MixRGB(0, c, Clamp(d * 1.25, 0, 1))
        Next
    Next
    texA = CreateTexture(im) : FreeImage im : im = CreateImage(h, h)
    For y = 0 To h - 1
        For x = 0 To h - 1
            u = (x + 0.5) * 2.0 / h - 1 : v = (y + 0.5) * 2.0 / h - 1 : d = 1 - Sqr(u * u + v * v) : f = Noise2(u * 3.5, v * 3.5, 2) * 0.6 + Noise2(u * 9, v * 9, 3) * 0.4 : c = CInt(165 + 90 * f)
            Grain im, x, y, Smooth(0.05, 0.8, d * 1.3 + (f - 0.5) * 1.1) * Smooth(0.0, 0.2, d), RGB(c, c, c)
        Next
    Next
    texP = CreateTexture(im) : FreeImage im : im = CreateImage(w, h)
    For y = 0 To h - 1
        For x = 0 To w - 1
            a = x * 6.2832 / w : u = 10 + CosR(a) * 1.2 : t = 10 + SinR(a) * 1.2 : v = 1 - y / (h - 1.0)
            f = Noise2(u * 1.6, t * 1.6 + v * 3, 41) * 0.55 + Noise2(u * 5, t * 5 + v * 9, 42) * 0.25 + Noise2(u * 2, t * 2 + v * 14, 43) * 0.35
            d = Clamp((f - 0.22) * 1.6, 0, 1) * (1 - Smooth(0.15, 0.95, v + (0.6 - f) * 0.8)) * (1 - Smooth(0.85, 1.0, v)) : c = CInt(150 + 100 * f) : Grain im, x, y, d, RGB(c, c, c)
        Next
    Next
    texS = CreateTexture(im) : FreeImage im : im = CreateImage(h, h)
    For y = 0 To h - 1
        For x = 0 To h - 1
            g = TerTile(x * 9.0 / h, y * 9.0 / h, 9, 5) : t = TerTile(x * 4.0 / h, y * 4.0 / h, 4, 14) * 0.55 + g * 0.3 + TerTile(x * 23.0 / h, y * 23.0 / h, 23, 8) * 0.15
            a = Smooth(0.38, 0.52, t) : c = CInt(20 + 30 * TerTile(x * 26.0 / h, y * 26.0 / h, 26, 8)) : Grain im, x, y, a, MixRGB(RGB(150, 40, 6), RGB(c + 8, c, c), a * 1.6 - 0.5)
        Next
    Next
    texW = CreateTexture(im) : FreeImage im : im = CreateImage(q, q) : Dim ice As Integer = CreateImage(q, q)
    For y = 0 To q - 1
        For x = 0 To q - 1
            u = x * 6.2832 / q : v = y * 6.2832 / q : f = SinR(u + 1.7 * SinR(v * 2)) * SinR(v + 1.3 * SinR(u * 3)) + 0.55 * SinR(u * 3 + 2 * SinR(v * 2) + 1) * SinR(v * 4 + SinR(u * 2))
            g = Wave(u * 4, v * 3) : t = Clamp(0.55 + f * 0.4 + (g - 0.5) * 0.7, 0, 1)
            SetPixel im, x, y, MixRGB(MixRGB(RGB(150, 14, 0), RGB(255, 96, 4), t * 1.7), RGB(255, 180, 50), t * 2.6 - 1.7)
            SetPixel ice, x, y, RGB(70 + CInt(g * 26), 128 + CInt(g * 26), 168 + CInt(Wave(u, v) * 40))
        Next
    Next
    ' thin wandering cracks in the lake ice, wrapping round the tile
    For x = 0 To 13
        u = Hash2(x, 1, 5) * q : v = Hash2(x, 2, 5) * q : a = Hash2(x, 3, 5) * 6.2832
        For y = 0 To 20 + CInt(40 * Hash2(x, 4, 5))
            a += (Hash2(x, y, 6) - 0.5) * 0.9 : u += CosR(a) : v += SinR(a) : SetPixel ice, (CInt(u) + q * 10) Mod q, (CInt(v) + q * 10) Mod q, RGB(150, 196, 226)
        Next
    Next
    texL = CreateTexture(im) : texC = CreateTexture(ice) : FreeImage im : FreeImage ice
End Sub
