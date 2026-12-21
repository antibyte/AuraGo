' effects.bas - the world's particle effects of Volcano Night: the smoke column (three overlapping plumes, an inner glow,
' embers and ash) in a gusting wind, the crater fire and lava fountain, lava blobs and bombs that tumble down the rock
' walls and cool from white-hot to crust (a 4-frame sheet), spatter that sticks, steam where a river meets the sea,
' mid and near rain, fireflies around the lantern and a mouse that pushes the smoke aside. Rates follow `amp`, the
' density factor of main.bas: 1 in the calm start (and in the golden), up to about 4 when the volcano has woken up.
Import scene
Import rock

Const FAR_STORM = 20000
Public Dim stormOn As Boolean
Public Dim smokeA, smokeB, smokeC, smokeD, plumeGlow, ash, fire, embers, fountain, blobs, bombs, bombBurst, sparks As Integer
Public Dim spatter, boom, fireball, steam, steamGlow, rain, nearRain, splash, farRain, flies As Integer
Dim windZ, mouseZ As Integer
Public Dim gust As Double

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

' PaintPuffs paints 2 frames of a 64 x 64 smoke puff in grey: a cauliflower of six overlapping balls, each shaded as a
' sphere lit from the upper left (the moon), so a pile of puffs looks like billowing smoke. ParticleLook tints them.
Function PaintPuffs() As Integer
    Dim img As Integer = CreateImage(128, 64)
    Dim ox() As Double = {0, 1, 0.7, 0, -0.7, -1, -0.7, 0, 0.7}
    Dim oy() As Double = {0, 0, 0.7, 1, 0.7, 0, -0.7, -1, -0.7}
    Dim cx(8), cy(8), cr(8) As Double
    Dim f, k, x, y, g As Integer
    Dim dx, dy, d2, h, best, lit, bn As Double
    For f = 0 To 1
        For k = 0 To 8
            If k = 0 Then
                cr(k) = 21 + 3 * Hsh01(f * 17)
            Else
                cr(k) = 8 + 8 * Hsh01(f * 17 + k)
            End If
            cx(k) = 32 + ox(k) * (12 + 10 * Hsh01(f * 17 + k + 20)) * Min(1, k)
            cy(k) = 32 + oy(k) * (12 + 10 * Hsh01(f * 17 + k + 40)) * Min(1, k)
        Next
        For y = 0 To 63
            For x = 0 To 63
                best = 0
                bn = 0
                For k = 0 To 8
                    dx = (x + 0.5 - cx(k)) / cr(k)
                    dy = (y + 0.5 - cy(k)) / cr(k)
                    d2 = dx * dx + dy * dy
                    If d2 < 1 Then
                        h = Sqr(1 - d2)
                        If h * cr(k) > best Then
                            best = h * cr(k)
                            lit = -0.5 * dx - 0.55 * dy + 0.67 * h
                            bn = Max(0.0, Min(1.0, 0.3 + 0.75 * lit))
                        End If
                    End If
                Next
                If best > 0 Then
                    g = CInt(255 * bn)
                    SetPixel img, 64 * f + x, y, RGB(g, g, g)
                End If
            Next
        Next
    Next
    SetFrames img, 64, 64
    Return img
End Function

' Lava makes an emitter on the crater floor that spawns along a line w wide, without zone forces.
Function Lava(cap As Integer, img As Integer, w As Double) As Integer
    Dim e As Integer = CreateParticles(cap, img)
    ParticlePosition e, CRATERX, CRATERY - 2, True
    ParticleShape e, "line", w
    ParticleDrag e, 0, 0
    Return e
End Function

' Burster makes an emitter that spawns only on demand (bursts and links), with its life and motion, no zone forces.
Public Function Burster(cap As Integer, img As Integer, life As Double, ls As Double, v As Double, dir As Double, sp As Double, gy As Double, vs As Double) As Integer
    Dim e As Integer = CreateParticles(cap, img)
    ParticleRate e, 0, life, ls
    ParticleMotion e, v, dir, sp, 0, gy, vs
    ParticleDrag e, 0, 0
    Return e
End Function

' Plume makes one smoke emitter on the crater: normal blend, three colours over the life, growing from small to huge.
Function Plume(cap As Integer, img As Integer, c0 As Integer, c1 As Integer, c2 As Integer, s0 As Double, s1 As Double, a0 As Double, a1 As Double, drag As Double) As Integer
    Dim e As Integer = CreateParticles(cap, img)
    ParticlePosition e, CRATERX, CRATERY - 4, True
    ParticleShape e, "line", 44
    If img <> 0 Then ParticleFrames e, 0, 1, 0
    ParticleBlend e, 0
    ParticleLook e, c0, c2, s0, s1, c1, 0.3
    ParticleFade e, a0, a1, 0.08, 0.45
    ParticleDrag e, drag, 1
    Return e
End Function

' BuildEffects makes the wind, the lantern attractor and every emitter. Custom emitters take no zone forces unless the
' wind or the lantern should move them, because the zone loop costs steps for every particle.
Public Sub BuildEffects()
    windZ = ParticleWind(60, -6, 480, -500, 1500, 620)
    Dim puffs As Integer = PaintPuffs()
    smokeC = Plume(900, 0, &HD07858, &H9A7E96, &HA09CCC, 50, 160, 0.8, 0.5, 0.4)
    smokeB = Plume(1200, puffs, &HFF8C46, &HA0646E, &HAAA8D0, 36, 135, 1, 0.7, 0.45)
    smokeD = Plume(900, puffs, &H3C282A, &H463C54, &H6E6C96, 30, 110, 0.95, 0.7, 0.45)
    smokeA = Plume(2400, puffs, &HFFAA5A, &HC27A74, &HBEBAE0, 22, 120, 1, 0.8, 0.35)
    plumeGlow = CreateParticles(900)
    ParticlePosition plumeGlow, CRATERX, CRATERY - 8, True
    ParticleShape plumeGlow, "line", 50
    ParticleLook plumeGlow, &HFF5A18, &H300800, 46, 105, &HC03A0C, 0.2
    ParticleFade plumeGlow, 0.26, 0, 0.1, 0.5
    ParticleDrag plumeGlow, 0.5, 1
    ash = CreateParticles(1000)
    ParticlePosition ash, CRATERX, CRATERY - 6, True
    ParticleShape ash, "line", 40
    ParticleBlend ash, 0
    ParticleLook ash, &H9A8CA0, &H3A3448, 5, 2, -1, 0.5
    ParticleFade ash, 0.8, 0, 0.1, 0.4
    ParticleDrag ash, 0.4, 1
    fire = ParticlePreset("fire", CRATERX, CRATERY - 2, 1.1)
    ParticleShape fire, "line", 62: ParticleDrag fire, 0.6, 0.25
    embers = ParticlePreset("embers", CRATERX, CRATERY - 4, 1.2)
    ParticleLook embers, &HFFD080, &HFF3008, 6, 2, -1, 0.4
    ParticleMotion embers, 110, 270, 40, 0, -40, 0.5
    fountain = Lava(1400, -1, 28)
    ParticleSpin fountain, 0, 0, True
    ParticleLook fountain, &HFFF6C8, &H6A0C00, 14, 6, &HFF8C22: ParticleFade fountain, 1, 0.2, 0.02, 0.4
    blobs = Lava(200, PaintBlobs(), 32)
    ParticleSpin blobs, -160, 160: ParticleFrames blobs, 0, 3, 1
    ParticleLook blobs, &HFFFFFF, &HFFFFFF, 14, 11, -1, 0.35: ParticleFade blobs, 1, 1, 0.02, 0.15
    ParticleBlend blobs, 0: ParticleCollide blobs, "bounce", 0.32, 0.45
    sparks = ParticlePreset("sparks", CRATERX, CRATERY, 0.6)
    ParticleCollide sparks, "none"
    ParticleRate sparks, 0, 0.45, 0.4: ParticleDrag sparks, 0.8, 0
    ParticleOnHit blobs, sparks, 2, 0.25
    spatter = Lava(600, 0, 26)
    ParticleCollide spatter, "stick"
    ParticleLook spatter, &HFFE6A0, &H2A0400, 5, 3.5, &HFF5A10: ParticleFade spatter, 1, 0, 0.02, 0.5
    bombBurst = Burster(2600, 0, 0.9, 0.35, 150, 270, 180, 260, 0.5)
    ParticleLook bombBurst, &HFFFFE0, &HC03000, 10, 2, &HFF8820: ParticleFade bombBurst, 1, 0, 0, 0.5
    bombs = Lava(80, 0, 24)
    ParticleRate bombs, 0, 1.15, 0.2: ParticleMotion bombs, 330, 270, 38, 0, 340, 0.35
    ParticleLook bombs, &HFFF4C0, &HFF4A0C, 30, 18, &HFF9A30: ParticleFade bombs, 1, 0.6, 0, 0.2
    ParticleOnDeath bombs, bombBurst, 30, 0.2
    boom = ParticlePreset("explosion", CRATERX, CRATERY - 10, 2.3)
    ParticleDrag boom, 2.2, 0
    fireball = Burster(160, 0, 1.3, 0.25, 230, 270, 180, -30, 0.5)
    ParticleLook fireball, &HFFF4D0, &H802000, 90, 170, &HFF8A28: ParticleFade fireball, 0.8, 0, 0.05, 0.6
    ParticleDrag fireball, 1.6, 0
    steam = ParticlePreset("smoke", 830, 386, 1)
    ParticleLook steam, &HB8A0A0, &H4A4658, 40, 170: ParticleFade steam, 0.4, 0, 0.15, 0.5
    ParticleMotion steam, 30, 270, 50, 0, -8, 0.3
    steamGlow = CreateParticles(500)
    ParticlePosition steamGlow, 830, 384, True
    ParticleShape steamGlow, "line", 36
    ParticleLook steamGlow, &HFF4A18, &H300A02, 60, 110: ParticleFade steamGlow, 0.12, 0, 0.2, 0.5
    ParticleMotion steamGlow, 40, 270, 25, 0, -10, 0.3
    rain = ParticlePreset("rain", camX, -40)
    ParticleDrag rain, 0, 0: ParticleBlend rain, 1: ParticleCollide rain, "none"
    ParticleLook rain, &HA8BCE6, &H7890C0, 17, 15: ParticleFade rain, 0.5, 0.32, 0.05, 0.1
    splash = Burster(3200, 0, 0.3, 0.4, 80, 270, 50, 520, 0.5)
    ParticleLook splash, &HD8E4FF, &H7088B8, 3.2, 1.6: ParticleFade splash, 0.75, 0, 0, 0.6
    ParticleOnDeath rain, splash, 1
    nearRain = Burster(5000, -1, 0.5, 0.15, 1100, 98, 1.5, 120, 0.06)
    ParticleShape nearRain, "line", 1500: ParticleSpin nearRain, 0, 0, True
    ParticleLook nearRain, &HC8D8FF, &H90A8E0, 44, 40: ParticleFade nearRain, 0.3, 0.2, 0.05, 0.1
    farRain = Burster(18000, -1, 0.82, 0.08, 600, 99, 1.5, 160, 0.06)
    ParticleShape farRain, "line", 1500: ParticleSpin farRain, 0, 0, True
    ParticleLook farRain, &H2A3450, &H1E2640, 12, 11: ParticleFade farRain, 0.6, 0.4, 0.05, 0.1
    flies = CreateParticles(260)
    ParticlePosition flies, LAMPX, LAMPY - 4, True: ParticleShape flies, "circle", 40
    ParticleMotion flies, 20, 0, 180, 0, 0, 0.7: ParticleDrag flies, 0.7, 1
    ParticleLook flies, &HF0FFA0, &H3A8A20, 9, 6, &HB8FF60, 0.4: ParticleFade flies, 0.95, 0, 0.3, 0.45
End Sub

' Boost sets the lava speeds and rates for the strength of the eruption (0 calm, 1 just erupted).
Sub Boost()
    ParticleRate fountain, 62 + 420 * eruption, 1.8, 0.25
    ParticleMotion fountain, 290 + 240 * eruption, 270, 15 + 12 * eruption, 0, 360, 0.3
    ParticleRate fire, 105 + 240 * eruption, 0.8, 0.3
    ParticleMotion blobs, 250 + 200 * eruption, 270, 24, 0, 340, 0.3
    ParticleRate blobs, 5 + 30 * eruption, 3.4, 0.2
    ParticleMotion spatter, 230 + 170 * eruption, 270, 26, 0, 340, 0.35
    ParticleRate spatter, 12 + 90 * eruption, 3.6, 0.25
End Sub

' UpdateEffects sets the wind and the density-dependent rates for this frame: the gusting wind that bends the plume, all
' the smoke, ember, ash, rain and steam rates (times amp, and the surge of an eruption), the two rains and the storm.
Public Sub UpdateEffects(dt As Double)
    Dim sg, a, tilt As Double
    heat = 1 + 0.8 * eruption
    If stormOn Then
        storm = Min(1.0, storm + dt * 0.5)
    Else
        storm = Max(0.0, storm - dt * 0.5)
    End If
    gust = (10 + 12 * Wave(st / 7.3) + 6 * Wave(st / 2.9 + 0.37)) * (1 + 2 * storm)
    Boost
    sg = 1 + 2.5 * eruption
    a = amp
    tilt = 270 + 3 + 0.55 * gust
    ParticleZoneForce windZ, 45 + 2.4 * gust, -6
    ParticleRate smokeA, 26 * a * sg, 4.6, 0.2
    ParticleMotion smokeA, 80 + 60 * eruption, tilt, 24, 0, -22, 0.3
    ParticleRate smokeB, 14 * a * sg, 4.2, 0.2
    ParticleMotion smokeB, 130 + 80 * eruption, tilt + 4, 38, 0, -24, 0.35
    ParticleRate smokeD, 11 * a * sg, 4.2, 0.2
    ParticleMotion smokeD, 100 + 70 * eruption, tilt + 2, 34, 0, -22, 0.35
    ParticleRate smokeC, 8 * a * sg, 6.5, 0.2
    ParticleMotion smokeC, 45, tilt + 8, 55, 0, -14, 0.3
    ParticleRate plumeGlow, 60 * a * sg, 1.2, 0.2
    ParticleMotion plumeGlow, 70 + 60 * eruption, tilt, 24, 0, -20, 0.3
    ParticleRate ash, 10 * a, 5, 0.25
    ParticleMotion ash, 70, tilt, 40, 0, -10, 0.4
    ParticleRate embers, 20 * a * (1 + eruption), 4.5, 0.4
    ParticleRate steam, 9 * a, 4, 0.25
    ParticleRate steamGlow, 7 * a, 1.6, 0.25
    ParticleRate flies, 9 + 5 * a, 3.2, 0.35
    ParticlePosition flies, LAMPX + 34 * Wave(st * 0.23), LAMPY - 6 + 22 * Wave(st * 0.23 + 0.25)
    ParticlePosition rain, camX, -40
    ParticleRate rain, 115 * a * (1 + 3 * storm), 0.88, 0.04
    ParticleMotion rain, 540, 100 - gust * 0.25, 2, 0, 200, 0.03
    ParticlePosition nearRain, camX, -80
    ParticleRate nearRain, 40 * a * (1 + 2 * storm), 0.5, 0.15
    ParticleMotion nearRain, 1100, 98 - gust * 0.3, 1.5, 0, 120, 0.06
    ParticlePosition farRain, camX, -60
    ParticleRate farRain, FAR_STORM * storm, 0.82, 0.08
    ParticleMotion farRain, 600, 99 - gust * 0.2, 1.5, 0, 160, 0.06
End Sub

' EruptBurst throws the lava of an eruption out of the crater: a fireball larger than the crater, a fireball of sparks,
' lava bombs that burst in the air, blobs, spatter, a surge of smoke and embers.
Public Sub EruptBurst()
    ParticleBurst boom, 300: ParticleBurst fireball, 70: ParticleBurst bombs, 18
    ParticleBurst blobs, 16: ParticleBurst spatter, 60: ParticleBurst fountain, 170: ParticleBurst embers, 70
    ParticleBurst smokeA, 70: ParticleBurst smokeB, 36: ParticleBurst smokeD, 30: ParticleBurst plumeGlow, 30
End Sub

' PushAt moves the mouse repeller to x, y (made on the first call); it blows smoke, embers and fireflies aside.
Public Sub PushAt(x As Double, y As Double)
    If mouseZ = 0 Then
        mouseZ = ParticleAttractor(x, y, 120, -2600)
    Else
        MoveParticleZone mouseZ, x, y
    End If
End Sub

' DrawSmokeFx draws the plume behind the rock, big and soft ones first, and the far rain of the storm.
Public Sub DrawSmokeFx()
    Layer 1
    DrawParticles farRain
    DrawParticles smokeC: DrawParticles smokeB: DrawParticles smokeD: DrawParticles smokeA
    DrawParticles plumeGlow: DrawParticles ash
End Sub

' DrawLavaFx draws what flies in front of the rock: spatter, blobs, bombs, sparks, the fountain, the fire, embers and fireball.
Public Sub DrawLavaFx()
    Layer 1
    DrawParticles spatter: DrawParticles blobs: DrawParticles bombBurst: DrawParticles bombs: DrawParticles sparks
    DrawParticles fountain: DrawParticles fire: DrawParticles embers: DrawParticles boom: DrawParticles fireball
End Sub

' DrawSteam draws the steam cloud at the river mouth in front of the sea, and the fireflies round the lantern.
Public Sub DrawSteam()
    Layer 1: DrawParticles steam: DrawParticles steamGlow
End Sub

Public Sub DrawNearFx()
    Layer 1
    DrawParticles rain
    DrawParticles splash
    Layer 1.25
    DrawParticles nearRain
End Sub

Public Sub DrawFireflies()
    Layer 1: DrawParticles flies
End Sub
