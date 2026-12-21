' scene.bas - the painted night of Volcano Night: sky, stars, moon and clouds, two far islands, the terraced volcano
' with its lava rivers, the sea with the moon and lava reflections, and the beach with its lantern. Layer points the
' camera for one parallax depth, so every layer drifts at its own speed while the camera pans. The four soft lights
' (moon halo, sky glow, crater glow, lantern) are particle emitters: four still soft dots each, whose fades add up to
' a glow that never flickers. The flat tops of the ledges are particle walls, so lava and rain land where the rock is
' drawn (keep isleXY and ledgeXY in step). All motion uses triangle waves and the demo's own random generator.

Public Const SW = 960
Public Const SH = 540
Public Const HALFW = 480
Public Const HORIZON = 392
Public Const CRATERX = 640
Public Const CRATERY = 150
Public Const BEACHY = 498
Public Const LAMPX = 904
Public Const LAMPY = 446
Public Dim camX As Double = 650
Public Dim st, shakeX, shakeY, storm, flash As Double
Public Dim heat As Double = 1
Dim rng As Integer = 90210
Dim moonL, skyL, craterL, lampL As Integer
Dim litHeat As Double = -1
Dim litStorm As Double = -1
Dim starX(139), starY(139), starC(139), walls(11) As Integer
Dim isle(44), farA(6), farB(6), sand(10), rockA(6), rockB(5) As Vec2
Dim isleXY() As Integer = {226, 402, 236, 394, 252, 380, 266, 364, 278, 350, 350, 350, 346, 328, 350, 304, 420, 304, 416, 282, 420, 258, 488, 258, 485, 236, 488, 214, 548, 214, 545, 196, 548, 176, 598, 176, 597, 164, 604, 152, 614, 149, 626, 156, 640, 162, 654, 156, 666, 148, 678, 150, 684, 160, 690, 172, 736, 172, 739, 193, 736, 214, 800, 214, 803, 238, 800, 262, 868, 262, 871, 286, 868, 310, 940, 310, 943, 333, 940, 356, 1012, 356, 1026, 370, 1042, 384, 1056, 394, 1068, 402}
Dim ledgeXY() As Integer = {278, 350, 350, 350, 304, 420, 420, 258, 488, 488, 214, 548, 548, 176, 598, 598, 162, 688, 688, 172, 736, 736, 214, 800, 800, 262, 868, 868, 310, 940, 940, 356, 1012}
Dim farAXY() As Integer = {-80, 396, -10, 380, 70, 366, 140, 370, 200, 362, 270, 378, 330, 396}
Dim farBXY() As Integer = {900, 396, 950, 380, 1010, 366, 1070, 360, 1130, 368, 1190, 384, 1220, 396}
Dim sandXY() As Integer = {-60, 500, 120, 494, 300, 498, 480, 492, 660, 497, 840, 493, 1020, 498, 1200, 494, 1380, 499, 1380, 560, -60, 560}
Dim rockAXY() As Integer = {80, 560, 96, 518, 140, 498, 196, 494, 244, 512, 274, 540, 284, 560}
Dim rockBXY() As Integer = {1090, 560, 1112, 512, 1166, 490, 1226, 486, 1270, 508, 1300, 560}
Dim riverA() As Integer = {664, 154, 692, 172, 730, 178, 742, 214, 786, 222, 806, 262, 850, 270, 874, 310, 918, 318, 946, 356, 996, 364, 1030, 392}
Dim riverB() As Integer = {612, 152, 598, 176, 566, 182, 548, 214, 512, 222, 488, 258, 462, 262}
Dim riverC() As Integer = {&H5A1400, &HFF6A14, &HFFE2A0}
Dim cloudXY() As Integer = {60, 64, 230, 300, 148, 280, 540, 52, 210, 760, 118, 300, 990, 76, 250, 1200, 132, 220}

' Rand is the demo's own random generator, a 32-bit LCG (Integer arithmetic wraps): 0 .. span - 1.
Public Function Rand(span As Integer) As Integer
    rng = rng * 1103515245 + 12345
    Return ((rng \ 65536) And 32767) Mod span
End Function

' Rand01 is a random Double from 0 to 1.
Public Function Rand01() As Double
    Return Rand(10000) / 9999.0
End Function

' Tri is a triangle wave of period 1 that runs from 1 down to -1 and back; Wave rounds its corners into a swing.
Public Function Tri(u As Double) As Double
    Return 4 * Abs(u - Int(u) - 0.5) - 1
End Function

Public Function Wave(u As Double) As Double
    Dim v As Double = Tri(u)
    Return v * (1.5 - 0.5 * v * v)
End Function

' Mix blends two colours (u = 0 gives a, 1 gives b); Shade scales a colour by k from 0 to 2, clipped at white.
Public Function Mix(a As Integer, b As Integer, u As Double) As Integer
    Dim v As Double = Max(0.0, Min(1.0, u))
    Return RGB(CInt(((a \ 65536) And 255) * (1 - v) + ((b \ 65536) And 255) * v), CInt(((a \ 256) And 255) * (1 - v) + ((b \ 256) And 255) * v), CInt((a And 255) * (1 - v) + (b And 255) * v))
End Function

Public Function Shade(c As Integer, k As Double) As Integer
    Dim v As Double = Max(0.0, Min(2.0, k))
    Return RGB(Min(255, CInt(((c \ 65536) And 255) * v)), Min(255, CInt(((c \ 256) And 255) * v)), Min(255, CInt((c And 255) * v)))
End Function

' Layer points the camera for a parallax depth p: 0 stays on the screen, 1 is the island, above 1 is nearer.
Public Sub Layer(p As Double)
    Camera HALFW + (camX - HALFW) * p + shakeX, 270 + shakeY
End Sub

' SoftLight makes a light: an emitter that keeps four still soft dots alive at x, y. Their fades rise and fall in
' turn, so their sum stays steady; Relight recolours them.
Function SoftLight(x As Double, y As Double, c As Integer, size As Double) As Integer
    Dim e As Integer = CreateParticles(6)
    ParticlePosition e, x, y, True
    ParticleMotion e, 0, 0, 0, 0, 0, 0
    ParticleRate e, 4, 1, 0
    ParticleLook e, c, c, size, size
    ParticleFade e, 0.5, 0.5, 0.5, 0.5
    ParticleDrag e, 0, 0
    Return e
End Function

' ToPoly fills a polygon from a flat list of x, y pairs.
Sub ToPoly(pts() As Vec2, xy() As Integer)
    Dim i As Integer
    For i = 0 To UBound(pts)
        pts(i) = Vec2(xy(2 * i), xy(2 * i + 1))
    Next
End Sub

' BuildScene scatters the stars, makes the polygons, the ledge walls with the beach as the ground, and the lights.
Public Sub BuildScene()
    Dim i As Integer
    For i = 0 To 139
        starX(i) = Rand(1000) - 20
        starY(i) = Rand(372)
        starC(i) = Mix(&H8A94B8, &HFFF6E8, Rand01())
    Next
    ToPoly isle, isleXY
    ToPoly farA, farAXY
    ToPoly farB, farBXY
    ToPoly sand, sandXY
    ToPoly rockA, rockAXY
    ToPoly rockB, rockBXY
    For i = 0 To 10
        walls(i) = ParticleWall(ledgeXY(3 * i), ledgeXY(3 * i + 1), ledgeXY(3 * i + 2) - ledgeXY(3 * i), HORIZON + 8 - ledgeXY(3 * i + 1))
    Next
    walls(11) = ParticleGround(BEACHY)
    moonL = SoftLight(330, 112, &H303850, 240)
    skyL = SoftLight(CRATERX, CRATERY + 10, &H5A1C08, 640)
    craterL = SoftLight(CRATERX, CRATERY + 8, &HB04A14, 200)
    lampL = SoftLight(LAMPX, LAMPY, &H7A5418, 150)
End Sub

' Relight recolours the lights when the heat of the volcano or the storm has changed. Rebuilding a colour table
' costs steps, so it does not happen every frame.
Public Sub Relight()
    If Abs(heat - litHeat) < 0.02 AndAlso Abs(storm - litStorm) < 0.02 Then Exit Sub
    litHeat = heat
    litStorm = storm
    ParticleLook skyL, Shade(&H5A1C08, heat), Shade(&H5A1C08, heat), 640, 640
    ParticleLook craterL, Shade(&HB04A14, heat), Shade(&HB04A14, heat), 200, 200
    ParticleLook moonL, Shade(&H303850, 1 - 0.85 * storm), Shade(&H303850, 1 - 0.85 * storm), 240, 240
End Sub

' DrawSky paints the sky bands, the twinkling stars, the moon with its halo and the drifting clouds, lit from below
' by the lava. The storm darkens all of it.
Public Sub DrawSky()
    Dim i As Integer
    Dim k, x, y, w As Double
    Layer 0
    For i = 0 To 29
        Rect -20, i * 14 - 20, SW + 40, 15, Mix(Mix(&H03040C, &H1E1838, i / 29.0), &H0A0B11, storm * 0.75)
    Next
    If storm < 0.95 Then
        Layer 0.08
        For i = 0 To 139
            k = (0.6 + 0.4 * Tri(st * 0.4 + i * 0.137)) * (1 - storm)
            If i Mod 7 = 0 Then
                Rect starX(i), starY(i), 2, 2, Shade(starC(i), k)
            Else
                PSet starX(i), starY(i), Shade(starC(i), k)
            End If
        Next
    End If
    Layer 0.12
    DrawParticles moonL
    k = 0.8 * storm
    Circle 330, 112, 24, Mix(&HF4F0DE, &H4A4C58, k)
    Circle 323, 106, 5, Mix(&HDDD6C0, &H44464F, k)
    Circle 338, 120, 3.5, Mix(&HDDD6C0, &H44464F, k)
    Circle 334, 101, 2.5, Mix(&HE4DECA, &H44464F, k)
    Layer 0.25
    For i = 0 To 5
        x = cloudXY(3 * i) + st * 5
        x = x - 1400 * Int((x + 200) / 1400)
        y = cloudXY(3 * i + 1)
        w = cloudXY(3 * i + 2) * (1 + 0.5 * storm)
        SetAlpha 0.55 + 0.4 * storm
        Ellipse x, y, w * 0.5, 10 + 8 * storm, &H141830
        Ellipse x - w * 0.2, y - 7, w * 0.26, 9 + 6 * storm, &H181C36
        Ellipse x + w * 0.18, y + 3, w * 0.3, 7 + 6 * storm, &H12162C
        SetAlpha 1
        SetBlend 1
        Ellipse x, y + 6, w * 0.42, 4, Shade(&H3A1206, heat * Max(0.0, 1 - Abs(x - CRATERX + 0.75 * (camX - HALFW)) / 380))
        Ellipse x - w * 0.1, y - 9, w * 0.3, 2.5, Shade(&H1A1E30, 1 - storm)
        SetBlend 0
    Next
End Sub

' DrawRidges adds the glow of the volcano to the sky and lays the two far islands on the horizon.
Public Sub DrawRidges()
    Layer 1
    DrawParticles skyL
    Layer 0.55
    FillPolygon farA, Mix(&H0E1026, &H090A10, storm)
    FillPolygon farB, Mix(&H0E1026, &H090A10, storm)
End Sub

' DrawIsland draws the volcano: the dark rock, the moonlit left flank, the ledges lit by the lava above them, the two
' lava rivers, the lava lake in the crater and the crater glow.
Public Sub DrawIsland()
    Dim i As Integer
    Layer 1
    FillPolygon isle, &H120D16
    SetBlend 1
    LineWidth 2
    For i = 0 To 18
        Line isleXY(2 * i), isleXY(2 * i + 1), isleXY(2 * i + 2), isleXY(2 * i + 3), Shade(&H232842, 1 - 0.7 * storm)
    Next
    For i = 0 To 10
        Line ledgeXY(3 * i), ledgeXY(3 * i + 1), ledgeXY(3 * i + 2), ledgeXY(3 * i + 1), Shade(&H4A1A08, heat * (1 - Abs(ledgeXY(3 * i) + ledgeXY(3 * i + 2) - 2 * CRATERX) / 900.0))
    Next
    River riverA, 0
    River riverB, 0.37
    Ellipse CRATERX, CRATERY + 11, 32, 5, Shade(&HFF8A2A, heat)
    DrawParticles craterL
    LineWidth 1
    SetBlend 0
End Sub

' River draws one lava river from a flat list of points in three glowing passes, with two pulses running down it.
Sub River(xy() As Integer, ph As Double)
    Dim i, k, n As Integer
    Dim f, x, y As Double
    n = (UBound(xy) + 1) \ 2
    For k = 0 To 2
        LineWidth 7 - 3 * k
        For i = 0 To n - 2
            Line xy(2 * i), xy(2 * i + 1), xy(2 * i + 2), xy(2 * i + 3), Shade(riverC(k), heat * 0.9)
        Next
    Next
    For k = 0 To 1
        f = st * 0.11 + ph + k * 0.5
        f = (f - Int(f)) * (n - 1)
        i = CInt(Int(f))
        f = f - i
        x = xy(2 * i) + (xy(2 * i + 2) - xy(2 * i)) * f
        y = xy(2 * i + 1) + (xy(2 * i + 3) - xy(2 * i + 1)) * f
        Circle x, y, 7, Shade(&H7A2404, heat)
        Circle x, y, 2.5, Shade(&HFFE8B0, heat)
    Next
End Sub

' DrawSea draws the sea bands, the bright horizon, the lava and moon reflections that shimmer down from the horizon,
' the glow at the river mouth and rows of wave glints that drift faster the nearer they are.
Public Sub DrawSea()
    Dim i, j As Integer
    Dim k, w, x, cx, mx As Double
    Layer 0
    For i = 0 To 7
        Rect -20, HORIZON + i * 14, SW + 40, 15, Mix(Mix(&H0F1532, &H04060E, i / 7.0), &H07080D, storm * 0.6)
    Next
    SetBlend 1
    Rect -20, HORIZON - 1, SW + 40, 3, Mix(&H22264A, &H0E1018, storm)
    LineWidth 2
    cx = CRATERX - (camX - HALFW)
    mx = 330 - (camX - HALFW) * 0.12
    For j = 0 To 13
        k = 0.6 + 0.4 * Tri(st * 0.9 + j * 0.31)
        w = (16 + j * 5) * k
        Line cx - w, HORIZON + 4 + j * 7, cx + w, HORIZON + 4 + j * 7, Shade(&H6A2006, heat * (1 - j / 15.0))
        w = (6 + j * 2) * (1.4 - k)
        Line mx - w, HORIZON + 5 + j * 7, mx + w, HORIZON + 5 + j * 7, Shade(&H40465E, (1 - storm) * (1 - j / 16.0))
    Next
    Ellipse 1030 - (camX - HALFW), HORIZON + 3, 34, 4, Shade(&H5A1A04, heat)
    LineWidth 1
    For j = 0 To 9
        For i = 0 To 5
            x = i * 197 + j * 89 - (camX - HALFW) * (1 + j * 0.03) + st * (6 + j)
            x = x - 1040 * Int((x + 40) / 1040)
            Line x, HORIZON + 8 + j * 10, x + 10 + j * 2, HORIZON + 8 + j * 10, Mix(&H161E40, &H141826, storm)
        Next
    Next
    SetBlend 0
End Sub

' DrawShore draws the beach with its wet moonlit edge, the lantern on its post and the near rocks, which pass by
' faster than everything else.
Public Sub DrawShore()
    Dim i As Integer
    Layer 1
    FillPolygon sand, &H0E0B11
    SetBlend 1
    LineWidth 2
    For i = 0 To 7
        Line sandXY(2 * i), sandXY(2 * i + 1), sandXY(2 * i + 2), sandXY(2 * i + 3), Shade(&H1C2036, 1 - 0.7 * storm)
    Next
    SetBlend 0
    LineWidth 3
    Line LAMPX, BEACHY - 2, LAMPX, LAMPY + 8, &H0B0909
    Line LAMPX - 7, LAMPY + 8, LAMPX + 7, LAMPY + 8, &H0B0909
    LineWidth 1
    Rect LAMPX - 5, LAMPY - 8, 10, 15, &H2A1A10
    DrawParticles lampL
    Circle LAMPX, LAMPY, 3.4 + 0.5 * Tri(st * 6.3), &HFFF2C0
    Layer 1.25
    FillPolygon rockA, &H060509
    FillPolygon rockB, &H060509
End Sub
