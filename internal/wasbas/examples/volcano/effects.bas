' effects.bas - every particle effect of Volcano Night: the smoke plume in a gusting wind, the lava fountain with fire
' and embers, lava blobs that tumble down the ledges and cool from white-hot to crust (a 4-frame sheet), sparks where
' they strike, spatter that sticks to the rock, steam where the lava meets the sea, rain that splashes on rock and
' sand, firework chains (rocket, shell, crackle) that pass their speed on, fireflies around the lantern, a meteor now
' and then, and a mouse that pushes the smoke aside. The storm brings far rain and lightning, an eruption a fireball.
Import scene

Const RAIN_BASE = 480
Const FAR_STORM = 20000
Const ROCKETV = 430.0
Const ROCKETG = 110.0
Public Dim eruption, shake As Double
Public Dim stormOn As Boolean
Dim smoke, fire, embers, fountain, blobs, sparks, spatter, boom, steam, rain, splash, farRain, flies As Integer
Dim flashE, crackle, meteor, windZ, lampZ, mouseZ, launches As Integer
Dim rocket(2), shell(2), trail(5) As Integer
Dim trX(5), trT(5), trDur(5), boltX(10), boltY(10) As Double
Dim boltT, boltNext, meteorT As Double
Dim shellMid() As Integer = {&HFF5AC8, &H5AE0FF, &HFFC23C}
Dim shellEnd() As Integer = {&H5A1A9A, &H103C9A, &H9A2A00}

' PaintBlobs paints the 4 frames of the 16 x 16 lava blob: white-hot, orange, red with the first crust and dark crust
' with glowing cracks. The lumpy outline comes from the random generator.
Function PaintBlobs() As Integer
    Dim img As Integer = CreateImage(64, 16)
    Dim core() As Integer = {&HFFF4C0, &HFFA838, &HD8400E, &H3A1C16}
    Dim rim() As Integer = {&HFFC050, &HE85A12, &H8A1E08, &H1E100E}
    Dim f, x, y, d, c As Integer
    For f = 0 To 3
        For y = 0 To 15
            For x = 0 To 15
                d = (x - 8) * (x - 8) + (y - 8) * (y - 8) + Rand(16)
                c = rim(f)
                If d < 30 Then c = core(f)
                If d < 30 AndAlso f >= 2 AndAlso Rand(4) = 0 Then c = core(5 - f)
                If d < 56 Then SetPixel img, 16 * f + x, y, c
            Next
        Next
    Next
    SetFrames img, 16, 16
    Return img
End Function

' Lava makes an emitter on the crater floor that spawns along a line w wide, without zone forces.
Function Lava(cap As Integer, img As Integer, w As Double) As Integer
    Dim e As Integer = CreateParticles(cap, img)
    ParticlePosition e, CRATERX, CRATERY, True
    ParticleShape e, "line", w
    ParticleDrag e, 0, 0
    Return e
End Function

' Burster makes an emitter that spawns only on demand (bursts and links), with its life and motion, no zone forces.
Function Burster(cap As Integer, img As Integer, life As Double, ls As Double, v As Double, dir As Double, sp As Double, gy As Double, vs As Double) As Integer
    Dim e As Integer = CreateParticles(cap, img)
    ParticleRate e, 0, life, ls
    ParticleMotion e, v, dir, sp, 0, gy, vs
    ParticleDrag e, 0, 0
    Return e
End Function

' BuildEffects makes the wind, the lantern attractor and every emitter. Custom emitters take no zone forces unless
' the wind or the lantern should move them, because the zone loop costs steps for every particle.
Public Sub BuildEffects()
    Dim c As Integer
    windZ = ParticleWind(20, -2)
    lampZ = ParticleAttractor(LAMPX, LAMPY - 8, 170, 90)
    smoke = ParticlePreset("smoke", CRATERX, CRATERY - 4, 1.6)
    ParticleRate smoke, 16, 4.8, 0.2
    ParticleLook smoke, &H6A3A26, &H1C1B24, 30, 165, &H3A3342, 0.3: ParticleFade smoke, 0.6, 0, 0.12, 0.55
    fire = ParticlePreset("fire", CRATERX, CRATERY + 2, 1.25)
    ParticleShape fire, "line", 54: ParticleDrag fire, 0.6, 0.25
    embers = ParticlePreset("embers", CRATERX, CRATERY, 1.2)
    ParticleRate embers, 36, 2.6, 0.4
    fountain = Lava(900, -1, 26)
    ParticleSpin fountain, 0, 0, True
    ParticleLook fountain, &HFFF6C8, &H6A0C00, 11, 5, &HFF8C22: ParticleFade fountain, 1, 0.2, 0.02, 0.4
    blobs = Lava(160, PaintBlobs(), 30)
    ParticleRate blobs, 5, 3.4, 0.2: ParticleSpin blobs, -160, 160: ParticleFrames blobs, 0, 3, 1
    ParticleLook blobs, &HFFFFFF, &HFFFFFF, 13, 10, -1, 0.35: ParticleFade blobs, 1, 1, 0.02, 0.15
    ParticleBlend blobs, 0: ParticleCollide blobs, "bounce", 0.32, 0.45
    sparks = ParticlePreset("sparks", CRATERX, CRATERY, 0.6)
    ParticleRate sparks, 0, 0.6, 0.4: ParticleDrag sparks, 0.8, 0
    ParticleOnHit blobs, sparks, 5, 0.25
    spatter = Lava(500, 0, 24)
    ParticleRate spatter, 22, 3.6, 0.25: ParticleCollide spatter, "stick"
    ParticleLook spatter, &HFFE6A0, &H2A0400, 5, 3.5, &HFF5A10: ParticleFade spatter, 1, 0, 0.02, 0.5
    boom = ParticlePreset("explosion", CRATERX, CRATERY - 10, 1.5)
    ParticleDrag boom, 2.2, 0
    steam = ParticlePreset("smoke", 1030, 388, 0.75)
    ParticleRate steam, 7, 3.4, 0.25
    ParticleLook steam, &H9AA0B4, &H3A4252, 18, 90: ParticleFade steam, 0.42, 0, 0.15, 0.5
    rain = ParticlePreset("rain", camX, -40)
    ParticleDrag rain, 0, 0: ParticleBlend rain, 1
    ParticleLook rain, &HA8BCE6, &H7890C0, 17, 15: ParticleFade rain, 0.5, 0.32, 0.05, 0.1
    splash = Burster(3200, 0, 0.3, 0.4, 80, 270, 50, 520, 0.5)
    ParticleLook splash, &HD8E4FF, &H7088B8, 3.2, 1.6: ParticleFade splash, 0.75, 0, 0, 0.6
    ParticleOnHit rain, splash, 2
    farRain = Burster(18000, -1, 0.82, 0.08, 600, 99, 1.5, 160, 0.06)
    ParticleShape farRain, "line", 1500: ParticleSpin farRain, 0, 0, True
    ParticleLook farRain, &H2A3450, &H1E2640, 12, 11: ParticleFade farRain, 0.6, 0.4, 0.05, 0.1
    flies = CreateParticles(180)
    ParticlePosition flies, LAMPX, LAMPY - 10, True: ParticleShape flies, "circle", 60
    ParticleRate flies, 16, 3.2, 0.35: ParticleMotion flies, 20, 0, 180, 0, 0, 0.7: ParticleDrag flies, 0.7, 1
    ParticleLook flies, &HF0FFA0, &H3A8A20, 9, 6, &HB8FF60, 0.4: ParticleFade flies, 0.95, 0, 0.3, 0.45
    flashE = Burster(24, 0, 0.4, 0, 0, 0, 0, 0, 0)
    ParticleLook flashE, &H6A5A70, &H000000, 260, 330: ParticleFade flashE, 1, 0, 0, 1
    crackle = Burster(1600, 0, 0.3, 0.5, 34, 270, 180, 60, 0.6)
    ParticleLook crackle, &HFFFFFF, &HFFE6A0, 6, 1, -1, 0.4: ParticleFade crackle, 1, 0, 0, 0.6
    meteor = Burster(4, -1, 0.9, 0, 520, 160, 0, 0, 0)
    ParticleLook meteor, &HFFFFFF, &H5A7ACC, 70, 24: ParticleFade meteor, 1, 0, 0, 0.6: ParticleSpin meteor, 0, 0, True
    For c = 0 To 2
        rocket(c) = Burster(12, -1, 1, 0, ROCKETV, 270, 0, ROCKETG, 0)
        ParticleLook rocket(c), &HFFF0C8, &HFFB050, 26, 18: ParticleFade rocket(c), 1, 0.9, 0, 0.05
        ParticleSpin rocket(c), 0, 0, True
        shell(c) = Burster(900, -1, 1.4, 0.15, 175, 270, 180, 70, 0.16)
        ParticleLook shell(c), &HFFFFFF, shellEnd(c), 15, 4, shellMid(c): ParticleFade shell(c), 1, 0, 0, 0.4
        ParticleDrag shell(c), 1.1, 0: ParticleSpin shell(c), 0, 0, True
        ParticleOnDeath rocket(c), shell(c), 150, 0.3: ParticleOnDeath shell(c), crackle, 2, 0.15
    Next
    For c = 0 To 5
        trail(c) = Burster(260, 0, 0.6, 0.4, 26, 90, 70, 90, 0.6)
        ParticleLook trail(c), &HFFE2A0, &H802008, 3.6, 1.2: ParticleFade trail(c), 0.9, 0, 0, 0.5
    Next
End Sub

' Boost sets the lava speeds and rates for the strength of the eruption (0 calm, 1 just erupted).
Sub Boost()
    ParticleRate fountain, 85 + 260 * eruption, 1.5, 0.25
    ParticleMotion fountain, 290 + 170 * eruption, 270, 15 + 10 * eruption, 0, 360, 0.3
    ParticleRate fire, 150 + 200 * eruption, 0.8, 0.3
    ParticleMotion blobs, 250 + 170 * eruption, 270, 24, 0, 340, 0.3
    ParticleMotion spatter, 230 + 150 * eruption, 270, 26, 0, 340, 0.35
End Sub

' UpdateEffects moves the effect state on by dt seconds, before UpdateParticles: the eruption, shake and storm
' levels, the gusting wind, both rains, the meteor, the rocket trails and the lightning.
Public Sub UpdateEffects(dt As Double)
    Dim s As Integer
    Dim gust As Double
    eruption = Max(0.0, eruption - dt / 2.5)
    shake = Max(0.0, shake - dt / 0.9)
    heat = 1 + 0.8 * eruption
    If stormOn Then
        storm = Min(1.0, storm + dt * 0.5)
    Else
        storm = Max(0.0, storm - dt * 0.5)
    End If
    gust = (10 + 12 * Wave(st / 7.3) + 6 * Wave(st / 2.9 + 0.37)) * (1 + 2 * storm)
    Boost
    ParticleZoneForce windZ, gust, -2
    ParticlePosition rain, camX, -40
    ParticleRate rain, RAIN_BASE * (1 + 3 * storm), 0.95, 0.1
    ParticleMotion rain, 540, 100 - gust * 0.25, 2, 0, 200, 0.03
    ParticlePosition farRain, camX, -60
    ParticleRate farRain, FAR_STORM * storm, 0.82, 0.08
    ParticleMotion farRain, 600, 99 - gust * 0.2, 1.5, 0, 160, 0.06
    meteorT -= dt
    If meteorT <= 0 AndAlso storm < 0.3 Then
        meteorT = 6 + 5 * Rand01()
        ParticleBurstAt meteor, camX - 200 + Rand(700), 30 + Rand(90), 1
    End If
    For s = 0 To 5
        If trDur(s) > 0 Then
            trT(s) = Min(trDur(s), trT(s) + dt)
            ParticlePosition trail(s), trX(s), HORIZON + 8 - ROCKETV * trT(s) + 0.5 * ROCKETG * trT(s) * trT(s)
            If trT(s) >= trDur(s) Then
                ParticleRate trail(s), 0, 0.6, 0.4
                ParticleBurstAt flashE, trX(s), HORIZON + 8 - ROCKETV * trT(s) + 0.5 * ROCKETG * trT(s) * trT(s), 1
                trDur(s) = 0
            End If
        End If
    Next
    Lightning dt
End Sub

' Lightning strikes every few seconds while the storm is strong: a jagged bolt behind the island and a flash that
' flickers out within a third of a second.
Sub Lightning(dt As Double)
    Dim i As Integer
    boltT = Max(0.0, boltT - dt)
    boltNext -= dt
    If storm > 0.6 AndAlso boltNext <= 0 Then
        boltNext = 1.6 + 4 * Rand01()
        boltT = 0.32
        boltX(0) = camX - 380 + Rand(760)
        boltY(0) = -10
        For i = 1 To 10
            boltX(i) = boltX(i - 1) + Rand(61) - 30
            boltY(i) = boltY(i - 1) + 30 + Rand(15)
        Next
    End If
    flash = boltT / 0.32 * (0.6 + 0.4 * Tri(boltT * 9))
End Sub

' LaunchFirework sends a rocket up from behind the horizon at x to burst at height y. The rocket lives exactly as
' long as its climb takes, its death fires the shell, and a trail emitter follows the same path.
Public Sub LaunchFirework(x As Double, y As Double)
    Dim c As Integer = launches Mod 3
    Dim s As Integer = launches Mod 6
    Dim d As Double = Max(80.0, Min(700.0, HORIZON + 8 - y))
    launches += 1
    trX(s) = x
    trT(s) = 0
    trDur(s) = (ROCKETV - Sqr(ROCKETV * ROCKETV - 2 * ROCKETG * d)) / ROCKETG
    ParticleRate rocket(c), 0, trDur(s), 0
    ParticleBurstAt rocket(c), x, HORIZON + 8, 1
    ParticlePosition trail(s), x, HORIZON + 8, True
    ParticleRate trail(s), 230, 0.6, 0.4
End Sub

' Erupt throws a fireball, lava blobs, spatter and smoke out of the crater and boosts the fountain. The boost, the
' heat of the lights and the camera shake fade over the next seconds (UpdateEffects).
Public Sub Erupt()
    eruption = 1
    shake = 1
    Boost
    ParticleBurst boom, 320
    ParticleBurst blobs, 24
    ParticleBurst spatter, 90
    ParticleBurst fountain, 200
    ParticleBurst embers, 70
    ParticleBurst smoke, 18
End Sub

' PushAt moves the mouse repeller to x, y (made on the first call); it blows smoke, embers and fireflies aside.
Public Sub PushAt(x As Double, y As Double)
    If mouseZ = 0 Then
        mouseZ = ParticleAttractor(x, y, 120, -2600)
    Else
        MoveParticleZone mouseZ, x, y
    End If
End Sub

' DrawSkyFx draws what happens far away, behind the island and the smoke: the meteor, the fireworks (flash, trails,
' rockets, shells, crackle) and the lightning bolt.
Public Sub DrawSkyFx()
    Dim i As Integer
    Layer 1
    DrawParticles meteor
    DrawParticles flashE
    For i = 0 To 5
        DrawParticles trail(i)
    Next
    For i = 0 To 2
        DrawParticles rocket(i)
        DrawParticles shell(i)
    Next
    DrawParticles crackle
    If boltT > 0 Then
        SetBlend 1
        SetAlpha Min(1.0, flash)
        For i = 0 To 9
            LineWidth 7
            Line boltX(i), boltY(i), boltX(i + 1), boltY(i + 1), &H3A4C9A
            LineWidth 2
            Line boltX(i), boltY(i), boltX(i + 1), boltY(i + 1), &HEAF2FF
        Next
        SetAlpha 1
        LineWidth 1
        SetBlend 0
    End If
End Sub

' DrawSmokeFx, DrawLavaFx and DrawNearFx draw the particle layers between the painted ones (order: main.bas).
Public Sub DrawSmokeFx()
    Layer 1: DrawParticles farRain: DrawParticles smoke
End Sub

Public Sub DrawLavaFx()
    Layer 1: DrawParticles steam: DrawParticles spatter: DrawParticles blobs: DrawParticles sparks
    DrawParticles fountain: DrawParticles fire: DrawParticles embers: DrawParticles boom
End Sub

Public Sub DrawNearFx()
    Layer 1: DrawParticles rain: DrawParticles splash
End Sub

' DrawFireflies draws the fireflies and, while lightning flickers, its flash over the whole picture.
Public Sub DrawFireflies()
    Layer 1
    DrawParticles flies
    If flash > 0.01 Then
        Layer 0
        SetBlend 1
        SetAlpha 0.3 * flash
        Rect -20, -20, SW + 40, SH + 40, &H9AA8D8
        SetAlpha 1
        SetBlend 0
    End If
End Sub
