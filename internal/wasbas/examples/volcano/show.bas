' show.bas - the spectacle of Volcano Night: fireworks (a rocket, a two-colour shell with a soft halo and falling
' crackle, each chained to the next by ParticleOnDeath), the eruption with its shock ring and plume lightning, the
' storm's lightning, rings of rain on the sea and an occasional meteor. They all push light into scene.bas (flash,
' fwGlow, eruption), so the rock, the sea and the sky answer every event.
Import scene
Import effects

Const ROCKETV = 430.0
Const ROCKETG = 110.0
Public Dim shake As Double
Dim rocket(2), rocketB(2), shellO(2), shellI(2), halo(2), flashE(2), trail(5), trC(5), crackle, meteor, launches As Integer
Dim trX(5), trT(5), trDur(5), bX1(159), bY1(159), bX2(159), bY2(159), bW(159) As Double
Dim bN(1) As Integer
Dim bT(1), bNext(1), bRedo(1), bEnd(3) As Double
Dim ringX(39), ringY(39), ringT(39) As Double
Dim ringAcc, shockT, meteorT As Double
Dim cOut() As Integer = {&HFF5AC8, &H5AE0FF, &HFFC23C}
Dim cOutEnd() As Integer = {&H5A1A9A, &H103C9A, &H9A2A00}
Dim cIn() As Integer = {&HFFE070, &HC8A8FF, &H70FF90}
Dim cInEnd() As Integer = {&H9A5A00, &H3A1A9A, &H0A5A20}

' BuildShow makes the firework, meteor and trail emitters; every rocket has an invisible twin that dies with it and
' bursts the inner shell.
Public Sub BuildShow()
    Dim c As Integer
    crackle = Burster(4000, 0, 0.9, 0.5, 34, 270, 180, 60, 0.6)
    ParticleLook crackle, &HFFFFFF, &HFFE6A0, 6, 1, -1, 0.4: ParticleFade crackle, 1, 0, 0, 0.6
    meteor = Burster(4, -1, 0.9, 0, 520, 160, 0, 0, 0)
    ParticleLook meteor, &HFFFFFF, &H5A7ACC, 70, 24: ParticleFade meteor, 1, 0, 0, 0.6: ParticleSpin meteor, 0, 0, True
    For c = 0 To 2
        rocket(c) = Burster(12, -1, 1, 0, ROCKETV, 270, 0, ROCKETG, 0)
        ParticleLook rocket(c), &HFFF0C8, &HFFB050, 26, 18: ParticleFade rocket(c), 1, 0.9, 0, 0.05
        ParticleSpin rocket(c), 0, 0, True
        rocketB(c) = Burster(12, 0, 1, 0, ROCKETV, 270, 0, ROCKETG, 0)
        ParticleLook rocketB(c), &H000000, &H000000, 1, 1: ParticleFade rocketB(c), 0, 0, 0, 0
        shellO(c) = Burster(700, -1, 1.1, 0.12, 270, 270, 180, 70, 0.4)
        ParticleLook shellO(c), &HFFFFFF, cOutEnd(c), 20, 6, cOut(c): ParticleFade shellO(c), 1, 0.35, 0, 0.4
        ParticleDrag shellO(c), 1.4, 0: ParticleSpin shellO(c), 0, 0, True
        shellI(c) = Burster(500, 0, 1.0, 0.12, 175, 270, 180, 80, 0.5)
        ParticleLook shellI(c), &HFFFFFF, cInEnd(c), 15, 3, cIn(c): ParticleFade shellI(c), 1, 0.35, 0, 0.4
        ParticleDrag shellI(c), 1.4, 0
        halo(c) = Burster(300, 0, 1.1, 0.2, 80, 270, 180, 10, 0.3)
        ParticleLook halo(c), cOut(c), &H000000, 56, 22: ParticleFade halo(c), 0.3, 0, 0.05, 0.6
        ParticleDrag halo(c), 1.2, 0
        flashE(c) = Burster(6, 0, 0.5, 0, 0, 0, 0, 0, 0)
        ParticleLook flashE(c), Shade(cOut(c), 0.5), &H000000, 300, 380: ParticleFade flashE(c), 1, 0, 0, 1
        ParticleOnDeath rocket(c), shellO(c), 170, 0.3: ParticleOnDeath rocketB(c), shellI(c), 90, 0.3
        ParticleOnDeath shellO(c), crackle, 1, 0.15
    Next
    For c = 0 To 5
        trail(c) = Burster(260, 0, 0.6, 0.4, 26, 90, 70, 90, 0.6)
        ParticleLook trail(c), &HFFE2A0, &H802008, 3.6, 1.2: ParticleFade trail(c), 0.9, 0, 0, 0.5
    Next
End Sub

' LaunchFirework sends a rocket up from behind the horizon at x to burst at height y. The rocket lives exactly as long
' as its climb takes, its death fires the shells, and a trail emitter follows the same path.
' The show grows with the density ramp: at amp 1 (wake 0) shells, pieces and crackle are the small, short ones the golden
' records; at amp 4 (wake 1) the shells live 0.8 s longer with up to 300 and 160 pieces, and the crackle is larger (up to 12 px),
' longer and doubled.
Public Sub LaunchFirework(x As Double, y As Double)
    Dim c As Integer = launches Mod 3
    Dim s As Integer = launches Mod 6
    Dim wake As Double = Max(0.0, Min(1.0, (amp - 1) / 3))
    Dim d As Double = Max(80.0, Min(700.0, HORIZON + 8 - y))
    launches += 1
    trX(s) = x
    trT(s) = 0
    trC(s) = c
    trDur(s) = (ROCKETV - Sqr(ROCKETV * ROCKETV - 2 * ROCKETG * d)) / ROCKETG
    ParticleRate shellO(c), 0, 1.1 + 0.8 * wake, 0.12
    ParticleRate shellI(c), 0, 1.0 + 0.8 * wake, 0.12
    ParticleOnDeath rocket(c), shellO(c), CInt(170 + 130 * wake), 0.3
    ParticleOnDeath rocketB(c), shellI(c), CInt(90 + 70 * wake), 0.3
    ParticleOnDeath shellO(c), crackle, CInt(1 + wake), 0.15
    ParticleRate crackle, 0, 0.9 + 0.5 * wake, 0.5
    ParticleLook crackle, &HFFFFFF, &HFFE6A0, 6 + 6 * wake, 1 + wake, -1, 0.4
    ParticleFade crackle, 1, 0, 0, 0.6 - 0.25 * wake
    ParticleRate rocket(c), 0, trDur(s), 0
    ParticleRate rocketB(c), 0, trDur(s), 0
    ParticleBurstAt rocket(c), x, HORIZON + 8, 1
    ParticleBurstAt rocketB(c), x, HORIZON + 8, 1
    ParticlePosition trail(s), x, HORIZON + 8, True
    ParticleRate trail(s), 230, 0.6, 0.4
End Sub

' Erupt starts an eruption: the lava of EruptBurst, camera shake, a shock ring and the first plume bolt. The heat, the
' shake and the lights fade over the next seconds (UpdateShow).
Public Sub Erupt()
    eruption = 1
    shake = 1
    shockT = 1
    bNext(1) = 0
    EruptBurst
End Sub

Sub AddSeg(k As Integer, x1 As Double, y1 As Double, x2 As Double, y2 As Double, w As Double)
    If bN(k) > 79 Then Exit Sub
    bX1(k * 80 + bN(k)) = x1: bY1(k * 80 + bN(k)) = y1
    bX2(k * 80 + bN(k)) = x2: bY2(k * 80 + bN(k)) = y2
    bW(k * 80 + bN(k)) = w
    bN(k) += 1
End Sub

' MakeBolt builds a jagged bolt with side branches into set k, from x0, y0 to x1, y1, out of random offsets.
Sub MakeBolt(k As Integer, x0 As Double, y0 As Double, x1 As Double, y1 As Double)
    Dim s, q As Integer
    Dim px, py, nx, ny, bx, by, dx As Double
    bN(k) = 0
    px = x0: py = y0
    For s = 1 To 9
        nx = x0 + (x1 - x0) * s / 9.0
        ny = y0 + (y1 - y0) * s / 9.0
        If s < 9 Then nx += Rand(53) - 26
        AddSeg k, px, py, nx, ny, 1
        If Rand(100) < 40 Then
            bx = nx: by = ny
            dx = (Rand(2) * 2 - 1) * (12 + Rand(16))
            For q = 1 To 3
                AddSeg k, bx, by, bx + dx + Rand(11) - 5, by + Abs(y1 - y0) / 11.0, 0.5
                bx = bX2(k * 80 + bN(k) - 1): by = bY2(k * 80 + bN(k) - 1)
            Next
        End If
        px = nx: py = ny
    Next
End Sub

' UpdateShow moves the show on by dt: eruption and shake fade, the rocket trails and their bursts, the bolts, the rings
' on the sea, the shock ring and the meteor, and sets flash and the firework light.
Public Sub UpdateShow(dt As Double)
    Dim s, i, c As Integer
    Dim f0, f1, y As Double
    eruption = Max(0.0, eruption - dt / 3.2)
    shake = Max(0.0, shake - dt / 0.9)
    shockT = Max(0.0, shockT - dt / 0.9)
    fwGlow = Max(0.0, fwGlow - dt / 1.4)
    meteorT -= dt
    If meteorT <= 0 AndAlso storm < 0.3 Then
        meteorT = 6 + 5 * Rand01()
        ParticleBurstAt meteor, camX - 200 + Rand(700), 30 + Rand(90), 1
    End If
    For s = 0 To 5
        If trDur(s) > 0 Then
            trT(s) = Min(trDur(s), trT(s) + dt)
            y = HORIZON + 8 - ROCKETV * trT(s) + 0.5 * ROCKETG * trT(s) * trT(s)
            ParticlePosition trail(s), trX(s), y
            If trT(s) >= trDur(s) Then
                c = trC(s)
                ParticleRate trail(s), 0, 0.6, 0.4
                ParticleBurstAt flashE(c), trX(s), y, 1
                ParticleBurstAt halo(c), trX(s), y, 28
                fwX = trX(s)
                fwCol = cOut(c)
                fwGlow = 1
                trDur(s) = 0
            End If
        End If
    Next
    For i = 0 To 1
        bT(i) = Max(0.0, bT(i) - dt)
        bNext(i) -= dt
        bRedo(i) -= dt
    Next
    If storm > 0.6 AndAlso bNext(0) <= 0 Then
        bNext(0) = 1.6 + 4 * Rand01()
        bT(0) = 0.32
        bRedo(0) = 0.1
        bEnd(0) = camX - 380 + Rand(760): bEnd(1) = -10
        bEnd(2) = camX - 420 + Rand(840): bEnd(3) = HORIZON - 20
        MakeBolt 0, bEnd(0), bEnd(1), bEnd(2), bEnd(3)
    End If
    If eruption > 0.3 AndAlso bNext(1) <= 0 Then
        bNext(1) = 0.1 + 0.3 * Rand01()
        bT(1) = 0.16
        MakeBolt 1, CRATERX + Rand(61) - 30, CRATERY - 40, CRATERX - 230 + Rand(461), -30 + Rand(90)
    End If
    f0 = bT(0) / 0.32 * (0.6 + 0.4 * Tri(bT(0) * 9))
    f1 = bT(1) / 0.16 * (0.6 + 0.4 * Tri(bT(1) * 17))
    flash = Max(f0, 0.5 * f1)
    ringAcc += (5 + 34 * storm) * amp * 0.5 * dt
    Do While ringAcc >= 1
        ringAcc -= 1
        For i = 0 To 39
            If ringT(i) <= 0 Then
                ringT(i) = 0.9
                ringY(i) = HORIZON + 10 + Rand(90)
                ringX(i) = Rand(1000) - 20
                Exit For
            End If
        Next
    Loop
    For i = 0 To 39
        ringT(i) = Max(0.0, ringT(i) - dt)
    Next
End Sub

' DrawSkyFx draws what happens in the sky behind the rock and in front of the plume: the meteor and the fireworks (flash,
' halo, trails, rockets, shells, crackle). The storm's lightning is drawn behind the plume.
Public Sub DrawSkyFx()
    Dim i As Integer
    Layer 1
    DrawBolts 0
    DrawParticles meteor
    For i = 0 To 5
        DrawParticles trail(i)
    Next
    For i = 0 To 2
        DrawParticles flashE(i)
        DrawParticles halo(i)
        DrawParticles rocket(i)
        DrawParticles rocketB(i)
        DrawParticles shellO(i)
        DrawParticles shellI(i)
    Next
    DrawParticles crackle
End Sub

' DrawBolts draws bolt set k in three additive passes (halo, body, core) while it lives, flickering.
Sub DrawBolts(k As Integer)
    Dim i, p As Integer
    Dim a, w As Double
    If bT(k) <= 0 Then Exit Sub
    If bRedo(k) <= 0 AndAlso k = 0 Then
        bRedo(k) = 0.08
        MakeBolt 0, bEnd(0), bEnd(1), bEnd(2), bEnd(3)
    End If
    a = Min(1.0, bT(k) * 7) * (0.7 + 0.3 * Tri(st * 31))
    SetBlend 1
    For p = 0 To 2
        SetAlpha a * (0.45 + 0.2 * p)
        For i = 0 To bN(k) - 1
            w = bW(k * 80 + i)
            LineWidth w * (9 - 3 * p) + 1 - 0.6 * p
            Line bX1(k * 80 + i), bY1(k * 80 + i), bX2(k * 80 + i), bY2(k * 80 + i), Mix(&H3A4C9A, &HFFFFFF, p / 2.0)
        Next
    Next
    SetAlpha 1
    LineWidth 1
    SetBlend 0
End Sub

' DrawPlumeFx draws the lightning of an eruption inside the plume.
Public Sub DrawPlumeFx()
    Layer 1
    DrawBolts 1
End Sub

' DrawShock draws the shock ring of an eruption over the whole picture, in front of the rock.
Public Sub DrawShock()
    Layer 1
    If shockT > 0 Then
        SetBlend 1
        SetAlpha shockT * 0.9
        LineWidth 9 * shockT + 2
        Circle CRATERX, CRATERY - 10, 30 + (1 - shockT) * 600, &HC86A30, False
        LineWidth 2
        Circle CRATERX, CRATERY - 10, 30 + (1 - shockT) * 600, &HFFE8C0, False
        SetAlpha 1
        LineWidth 1
        SetBlend 0
    End If
End Sub

' DrawRings draws the rings of the rain on the sea: thin ellipses that widen and fade.
Public Sub DrawRings()
    Dim i As Integer
    Dim u, r As Double
    Layer 0
    SetBlend 1
    For i = 0 To 39
        If ringT(i) > 0 Then
            u = 1 - ringT(i) / 0.9
            r = (3 + 22 * u) * (0.5 + (ringY(i) - HORIZON) / 100.0)
            SetAlpha 0.55 * (1 - u)
            Ellipse ringX(i), ringY(i), r, r * 0.25, &H7C8CC0, False
        End If
    Next
    SetAlpha 1
    SetBlend 0
End Sub

' DrawOverlay draws, over the whole picture, the flash of the lightning and the tint of a firework or an eruption.
Public Sub DrawOverlay()
    If flash < 0.01 AndAlso fwGlow < 0.01 AndAlso eruption < 0.01 Then Exit Sub
    Layer 0
    SetBlend 1
    SetAlpha 0.3 * flash
    Rect -20, -20, SW + 40, SH + 40, &H9AA8D8
    SetAlpha 0.13 * fwGlow
    Rect -20, -20, SW + 40, SH + 40, fwCol
    SetAlpha 0.06 * eruption * eruption
    Rect -20, -20, SW + 40, SH + 40, &HFF5A18
    SetAlpha 1
    SetBlend 0
End Sub
