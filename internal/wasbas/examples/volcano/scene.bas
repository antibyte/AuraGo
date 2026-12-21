' scene.bas - the painted night of Volcano Night: sky, stars, moon and clouds, the far islands, the sea with its fire
' and moon glints, the beach and the boat with its lantern, plus the shared state and helpers of every other file.
' Layer points the camera for one parallax depth, so every layer drifts at its own speed while the camera pans. The four
' soft lights (moon halo, sky glow, crater glow, lantern) are particle emitters: still soft dots whose fades add up to a
' glow that never flickers. All motion uses triangle waves and the demo's own random generator; no host maths.

Public Const SW = 960
Public Const SH = 540
Public Const HALFW = 480
Public Const HORIZON = 392
Public Const CRATERX = 646
Public Const CRATERY = 196
Public Const BEACHY = 498
Public Const BOATX = 950
Public Const BOATY = 452
Public Const LAMPX = 973
Public Const LAMPY = 425
Public Dim camX As Double = 650
Public Dim st, shakeX, shakeY, storm, flash, eruption, boltGlow, fwGlow, fwX As Double
Public Dim heat As Double = 1
Public Dim amp As Double = 1
Public Dim fwCol As Integer = &HFFA040
Dim rng As Integer = 90210
Public Dim craterL As Integer
Dim moonL, skyL, lampL As Integer
Dim litHeat As Double = -1
Dim litStorm As Double = -1
Dim starX(139), starY(139), starC(419), skyC(29), seaC(7) As Integer
Dim farA(6), farB(6), sand(10), rockA(6), rockB(5) As Vec2
Dim farAXY() As Integer = {-80, 396, -10, 380, 70, 366, 140, 370, 200, 362, 270, 378, 330, 396}
Dim farBXY() As Integer = {900, 396, 950, 380, 1010, 366, 1070, 360, 1130, 368, 1190, 384, 1220, 396}
Dim sandXY() As Integer = {-60, 500, 120, 494, 300, 498, 480, 492, 660, 497, 840, 493, 1020, 498, 1200, 494, 1380, 499, 1380, 560, -60, 560}
Dim rockAXY() As Integer = {80, 560, 96, 518, 140, 498, 196, 494, 244, 512, 274, 540, 284, 560}
Dim rockBXY() As Integer = {1090, 560, 1112, 512, 1166, 490, 1226, 486, 1270, 508, 1300, 560}
Dim cloudXY() As Integer = {60, 64, 230, 300, 148, 280, 540, 52, 210, 760, 118, 300, 990, 76, 250, 1200, 132, 220}

' Rand is the demo's own random generator, a 32-bit LCG (Integer arithmetic wraps): 0 .. span - 1.
Public Function Rand(span As Integer) As Integer
    rng = rng * 1103515245 + 12345
    Return ((rng \ 65536) And 32767) Mod span
End Function

Public Function Rand01() As Double
    Return Rand(10000) / 9999.0
End Function

' Hsh is a stateless hash of n (0 .. 32767); Hsh01 maps it to 0 .. 1. Equal input gives equal output.
Public Function Hsh(n As Integer) As Integer
    Dim h As Integer = (n + 7919) * 1103515245 + 12345
    h = h * 1103515245 + 12345
    Return (h \ 65536) And 32767
End Function

Public Function Hsh01(n As Integer) As Double
    Return Hsh(n) / 32767.0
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

' SoftLight makes a light: an emitter that keeps four still soft dots alive at x, y. Their fades rise and fall in turn,
' so their sum stays steady; Relight recolours them.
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

Sub ToPoly(pts() As Vec2, xy() As Integer)
    Dim i As Integer
    For i = 0 To UBound(pts)
        pts(i) = Vec2(xy(2 * i), xy(2 * i + 1))
    Next
End Sub

' BuildScene scatters the stars (three brightness steps each), makes the polygons and the lights.
Public Sub BuildScene()
    Dim i As Integer
    Dim c As Integer
    For i = 0 To 139
        starX(i) = Rand(1000) - 20
        starY(i) = Rand(372)
        c = Mix(&H8A94B8, &HFFF6E8, Rand01())
        starC(3 * i) = Shade(c, 0.35)
        starC(3 * i + 1) = Shade(c, 0.7)
        starC(3 * i + 2) = c
    Next
    ToPoly farA, farAXY
    ToPoly farB, farBXY
    ToPoly sand, sandXY
    ToPoly rockA, rockAXY
    ToPoly rockB, rockBXY
    moonL = SoftLight(330, 112, &H303850, 240)
    skyL = SoftLight(CRATERX, CRATERY - 20, &H5A1C08, 700)
    craterL = SoftLight(CRATERX, CRATERY, &HB04A14, 220)
    lampL = SoftLight(LAMPX, LAMPY, &H7A5418, 150)
End Sub

' Relight rebuilds the sky and sea colour tables and recolours the lights when the heat or the storm has changed.
Public Sub Relight()
    Dim i As Integer
    If Abs(heat - litHeat) < 0.02 AndAlso Abs(storm - litStorm) < 0.02 Then Exit Sub
    litHeat = heat
    litStorm = storm
    For i = 0 To 29
        skyC(i) = Mix(Mix(&H03040C, &H1E1838, i / 29.0), &H0A0B11, storm * 0.75)
    Next
    For i = 0 To 7
        seaC(i) = Mix(Mix(&H0F1532, &H04060E, i / 7.0), &H07080D, storm * 0.6)
    Next
    ParticleLook skyL, Shade(&H5A1C08, heat), Shade(&H5A1C08, heat), 700, 700
    ParticleLook craterL, Shade(&HB04A14, heat), Shade(&HB04A14, heat), 220, 220
    ParticleLook moonL, Shade(&H303850, 1 - 0.85 * storm), Shade(&H303850, 1 - 0.85 * storm), 240, 240
End Sub

' DrawSky paints the sky bands, the red glow of an eruption, the twinkling stars, the moon with its halo and the
' drifting clouds, lit from below by the lava. The storm darkens all of it.
Public Sub DrawSky()
    Dim i As Integer
    Dim k, x, y, w As Double
    Layer 0
    For i = 0 To 29
        Rect -20, i * 14 - 20, SW + 40, 15, skyC(i)
    Next
    If eruption > 0.02 Then
        SetBlend 1
        For i = 0 To 11
            SetAlpha Min(1.0, 0.65 * eruption * (1 - i / 12.0))
            Rect -20, 34 * i, SW + 40, 34, &H3A0C04
        Next
        SetAlpha 1
        SetBlend 0
    End If
    If storm < 0.95 Then
        Layer 0.08
        For i = 0 To 139
            k = (1 - storm) * (1.5 + 1.4 * Tri(st * 0.4 + i * 0.137))
            If i Mod 7 = 0 Then
                Rect starX(i), starY(i), 2, 2, starC(3 * i + Max(0, Min(2, CInt(Int(k)))))
            Else
                PSet starX(i), starY(i), starC(3 * i + Max(0, Min(2, CInt(Int(k)))))
            End If
        Next
    End If
    Layer 0.12
    DrawParticles moonL
    k = 0.8 * storm
    Circle 330, 112, 24, Mix(&HF4F0DE, &H4A4C58, k)
    Circle 323, 106, 5, Mix(&HDDD6C0, &H44464F, k): Circle 338, 120, 3.5, Mix(&HDDD6C0, &H44464F, k)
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
        Ellipse x, y + 6, w * 0.42, 4, Shade(&H3A1206, (heat + 1.5 * eruption) * Max(0.0, 1 - Abs(x - CRATERX + 0.75 * (camX - HALFW)) / 380))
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

' Glints draws the sparkle of light on the water: n short additive dashes per row, spread across the width w of a
' column at x (screen). Each dash lives about 0.6 s at a place taken from a hash, so the surface glitters and flickers
' instead of showing static stripes. col is the dash colour, k its strength.
Sub Glints(x As Double, w0 As Double, wGrow As Double, n As Integer, col As Integer, k As Double, seed As Integer)
    Dim j, g, slot As Integer
    Dim u, f, w, gx As Double
    If k < 0.02 Then Exit Sub
    For j = 0 To 13
        w = w0 + j * wGrow
        For g = 0 To n - 1
            u = st * 1.7 + j * 0.37 + g * 0.61
            slot = CInt(Int(u))
            f = 1 - Abs(2 * (u - slot) - 1)
            gx = x + (Hsh01(seed + j * 131 + g * 17 + slot * 7) - 0.5) * 2 * w
            SetAlpha Min(1.0, k * f * (1 - j / 16.0) * (1.15 - Abs(gx - x) / (w + 8)))
            Line gx - 2 - (g Mod 3) * 2 - j * 0.3, HORIZON + 4 + j * 7, gx + 2 + (g Mod 3) * 2 + j * 0.3, HORIZON + 4 + j * 7, col
        Next
    Next
End Sub

' DrawSea draws the sea bands and the bright horizon, the glints of the moon, of the lava (stronger in an eruption), of
' a firework and of the lantern, the glow at the river mouth and rows of dark wave ripples that drift faster the nearer.
Public Sub DrawSea()
    Dim i, j As Integer
    Dim x, cx, mx As Double
    Layer 0
    For i = 0 To 7
        Rect -20, HORIZON + i * 14, SW + 40, 15, seaC(i)
    Next
    SetBlend 1
    Rect -20, HORIZON - 1, SW + 40, 3, Mix(&H22264A, &H0E1018, storm)
    LineWidth 2
    cx = CRATERX - (camX - HALFW)
    mx = 330 - (camX - HALFW) * 0.12
    Glints mx, 6, 2, 3, &H9AA4D0, 0.5 * (1 - storm), 11
    Glints cx, 16 * (1 + eruption), 6 * (1 + eruption), Min(14, 3 + CInt(2 * amp)), &HFF7A24, Min(1.0, 0.8 * (heat + eruption)), 5000
    Glints fwX - (camX - HALFW), 30, 9, 5, fwCol, fwGlow * 0.8, 9000
    SetAlpha 1
    Ellipse 830 - (camX - HALFW), HORIZON + 3, 40, 4, Shade(&H5A1A04, heat)
    LineWidth 1
    For j = 0 To 9
        For i = 0 To 4
            x = i * 227 + j * 89 - (camX - HALFW) * (1 + j * 0.03) + st * (6 + j)
            x = x - 1135 * Int((x + 40) / 1135)
            Line x, HORIZON + 8 + j * 10, x + 10 + j * 2, HORIZON + 8 + j * 10, Mix(&H161E40, &H141826, storm)
        Next
    Next
    SetBlend 0
End Sub

' DrawBoat draws the small fishing boat with its lantern on a pole, bobbing on the swell, and the lantern's own glints.
Public Sub DrawBoat()
    Dim j As Integer
    Dim b, lx As Double
    Layer 1
    b = BOATY + 2 * Wave(st * 0.35)
    Triangle BOATX - 28, b - 7, BOATX + 32, b - 11, BOATX + 22, b + 6, &H0A0910: Triangle BOATX - 28, b - 7, BOATX + 22, b + 6, BOATX - 18, b + 6, &H0A0910
    Rect BOATX - 12, b - 17, 16, 10, &H0D0B12
    LineWidth 2
    Line BOATX - 28, b - 7, BOATX + 32, b - 11, Shade(&H3A4468, 1 - 0.7 * storm)
    Line BOATX + 30, b - 11, BOATX + 26, b - 34, &H0A0910: Line BOATX + 26, b - 34, BOATX + 22, b - 32, &H0A0910
    LineWidth 1
    Rect BOATX + 20, b - 31, 5, 9, &H2A1A10
    Circle LAMPX, b - 27, 3.2 + 0.5 * Tri(st * 6.3), &HFFF2C0
    Layer 0
    lx = LAMPX - (camX - HALFW)
    SetBlend 1
    LineWidth 2
    For j = 0 To 7
        SetAlpha 0.5 * (1 - j / 9.0) * (0.6 + 0.4 * Tri(st * 3.1 + j * 0.43))
        Line lx - 3 - j - 1.5 * Tri(st * 2 + j), b + 6 + j * 4, lx + 3 + j + 1.5 * Tri(st * 2 + j), b + 6 + j * 4, &HFFC870
    Next
    SetAlpha 1
    LineWidth 1
    SetBlend 0
    Layer 1
    DrawParticles lampL
End Sub

' DrawShore draws the beach with its wet moonlit edge and the near rocks, which pass by faster than everything else.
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
    LineWidth 1
    Layer 1.25
    FillPolygon rockA, &H060509
    FillPolygon rockB, &H060509
End Sub
