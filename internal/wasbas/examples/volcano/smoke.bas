' smoke.bas - the smoke column of Volcano Night, built from the soft built-in dot only. Billows come in three depth
' slices (dark and wide at the back, bright and small in front); every puff is a PAIR of particles: a dark body and a
' smaller, lighter highlight that drifts a little up and to the left, towards the moon. A pair stays together because the
' program itself starts both with equal life and speed, no spread and the same drag (engine random streams differ per
' emitter, so two emitters cannot share a seed): ParticleBurstAt puts one particle in each at the same spot, and only
' their gravity differs by a few pixels per second squared, which slowly pulls the highlight away from the body. The
' colour runs from glowing orange-red at the crater through dark red-brown to a grey-violet with a cool moonlit edge.
Import scene

Dim body(2), lite(2), haze As Integer
Dim acc(2) As Double
Dim rate() As Double = {12, 16, 12}
Dim bodyC() As Integer = {&HA84418, &H5C4048, &H5A5880, &HCC5A22, &H70505A, &H767498, &HEC7430, &H88626C, &H9290BC}
Dim liteC() As Integer = {&HFF7A30, &H8A5868, &HA4A8DC, &HFF9040, &HA87888, &HB8BCEC, &HFFB468, &HC09CA8, &HD0D4FF}
Dim sz() As Integer = {48, 170, 38, 150, 28, 125}
Dim lastTilt As Double = 270

' BuildSmoke makes the three slices with their body and highlight emitters, and a thin haze behind them.
Public Sub BuildSmoke()
    Dim s As Integer
    For s = 0 To 2
        body(s) = CreateParticles(900)
        lite(s) = CreateParticles(900)
        ParticleBlend body(s), 0: ParticleBlend lite(s), 0
        ParticleLook body(s), bodyC(3 * s), bodyC(3 * s + 2), sz(2 * s), sz(2 * s + 1), bodyC(3 * s + 1), 0
        ParticleFade body(s), 1, 0.85, 0.08, 0.4
        ParticleLook lite(s), liteC(3 * s), liteC(3 * s + 2), sz(2 * s) * 0.6, sz(2 * s + 1) * 0.6, liteC(3 * s + 1), 0
        ParticleFade lite(s), 0.5 + 0.1 * s, 0.4, 0.08, 0.4
        ParticleDrag body(s), 0.45, 1
        ParticleDrag lite(s), 0.45, 1
    Next
    haze = CreateParticles(500)
    ParticlePosition haze, CRATERX, CRATERY - 4, True
    ParticleShape haze, "line", 44
    ParticleBlend haze, 0
    ParticleLook haze, &HD07858, &HA09CCC, 50, 160, &H9A7E96, 0.2
    ParticleFade haze, 0.45, 0.25, 0.08, 0.45
    ParticleDrag haze, 0.4, 1
End Sub

' Puff starts one pair in slice s: the same place, speed, direction and life for both, the highlight with its gravity
' turned a little up and left.
Sub Puff(s As Integer, v As Double, tilt As Double)
    Dim x, dir, lf As Double
    x = CRATERX + (Rand01() - 0.5) * 44
    dir = tilt + (Rand01() - 0.5) * (30 + 10 * s)
    lf = 3.4 + 1.8 * Rand01()
    ParticleRate body(s), 0, lf, 0
    ParticleMotion body(s), v, dir, 0, 0, -22, 0
    ParticleBurstAt body(s), x, CRATERY - 4, 1
    ParticleRate lite(s), 0, lf, 0
    ParticleMotion lite(s), v, dir, 0, -13 - 4 * s, -34, 0
    ParticleBurstAt lite(s), x, CRATERY - 4, 1
End Sub

' UpdateSmoke starts this frame's puffs (the rates times amp and the eruption surge sg) and steers the haze.
Public Sub UpdateSmoke(dt As Double, tilt As Double, sg As Double)
    Dim s, n As Integer
    lastTilt = tilt
    For s = 0 To 2
        acc(s) = Min(acc(s) + rate(s) * amp * sg * dt, 40.0)
        n = 0
        Do While acc(s) >= 1 AndAlso n < 40
            Puff s, 60 + 55 * Rand01() + 70 * eruption, tilt
            acc(s) -= 1
            n += 1
        Loop
    Next
    ParticleRate haze, 6 * amp * sg, 6.5, 0.2
    ParticleMotion haze, 45, tilt + 8, 55, 0, -14, 0.3
End Sub

' SmokeSurge throws a burst of fast puffs out of the crater when the volcano erupts.
Public Sub SmokeSurge()
    Dim i As Integer
    For i = 0 To 31
        Puff i Mod 3, 110 + 90 * Rand01(), lastTilt
    Next
    ParticleBurst haze, 20
End Sub

' DrawSmoke draws the haze and then the slices back to front, each body followed by its highlight.
Public Sub DrawSmoke()
    Dim s As Integer
    DrawParticles haze
    For s = 0 To 2
        DrawParticles body(s)
        DrawParticles lite(s)
    Next
End Sub
