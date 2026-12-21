' Volcano Night
' ----------------------------------------------------------------------------
' Shows: the 2D particle system at full strength - presets and custom emitters, a sprite sheet that cools frame by
' frame, wind and attractor zones, bouncing, sticking and dying collisions on walls and the ground, sub-emitter chains
' that pass their speed on, additive and normal blending, prewarming, and parallax layers through the camera. The rock
' is no particle: 416 lit triangles whose light follows the moon, the crater, the lava, lightning and every firework.
'
' A volcanic island smokes and glows under the moon. A tall plume of smoke, embers and ash bends in the gusts, lava
' runs down the rock and steams where it meets the sea, and a boat's lantern draws fireflies. Click or press F for a
' firework, Space for an eruption, D for a storm of up to 20,000 particles, S for slow motion; the mouse pushes the
' smoke aside. Esc quits. Even the soft lights are particles: overlapping glows whose sum stays steady.
'
' The volcano wakes up. From 2.2 seconds on, a density factor amp rises from 1 to 4 over 8 seconds: more smoke, embers,
' ash, rain, glints and steam. A governor keeps the machine from choking: every quarter second it compares the work per
' frame (milliseconds from the end of one Flip to just before the next) and the frame rate with the best rate seen so
' far, which decays slowly. Work above 75 percent of that frame interval, or a rate below 70 percent of the best, four
' readings in a row, lowers the limit of amp; work below 50 percent with at least 90 percent of the best rate, four
' times, raises it again. So a 30 Hz screen is no reason to stay thin. The headless golden runs only 125 frames
' (2.08 seconds), never reaches the ramp and so stays cheap and exact: it records the calm start (amp 1) with an
' eruption and a firework.
Import scene
Import rock
Import effects
Import show
Import boat

Const WARMUP = 40
Const AMP_T0 = 2.2
Const AMP_SPAN = 8.0
Const AMP_MAX = 4.0
Const GOV_FLOOR = 1.0
Dim dt, simDt, ampLimit, best As Double
Dim slow As Double = 1
Dim slowOn As Boolean
Dim fps, framesSeen, lastTick, lastMX, lastMY, fwNext, lowCnt, highCnt, workSum, frameStart As Integer
Dim fwDX() As Integer = {230, -250, 330, -120, 90, -340}
Dim fwY() As Integer = {96, 118, 110, 140, 86, 150}

' Thousands writes n with a comma between groups of three digits.
Function Thousands(n As Integer) As String
    If n < 1000 Then Return Str(n)
    Return Thousands(n \ 1000) & "," & Right(Str(1000 + n Mod 1000), 3)
End Function

' Chip draws a small framed caption at x on the mode row of the HUD.
Sub Chip(x As Integer, caption As String, c As Integer)
    SetAlpha 0.5
    Rect x, 72, Len(caption) * 7 + 16, 18, &H000000
    SetAlpha 1
    Rect x, 72, Len(caption) * 7 + 16, 18, c, False
    DrawText x + 8, 75, caption, c
End Sub

' Govern runs after each new frame-rate reading (every quarter second) with the average work per frame in milliseconds.
' best is the highest rate seen, losing 1 percent per reading. Four overloaded readings in a row lower the limit of amp,
' four with room raise it. A slow GPU spends its time inside Flip, where work does not show it, hence the rate test.
Sub Govern(work As Double)
    best = Max(fps, best * 0.99)
    If best < 1 Then Return
    Dim gap As Double = 1000 / best
    If work > 0.75 * gap OrElse fps < 0.7 * best Then lowCnt += 1 Else lowCnt = 0
    If work < 0.5 * gap AndAlso fps >= 0.9 * best Then highCnt += 1 Else highCnt = 0
    If lowCnt >= 4 Then
        ampLimit = Max(GOV_FLOOR, ampLimit - 0.4)
        lowCnt = 0
    End If
    If highCnt >= 4 Then
        ampLimit = Min(AMP_MAX, ampLimit + 0.2)
        highCnt = 0
    End If
End Sub

' DrawHud draws, on the screen, the title, the live particle count with the frame rate, the active modes and the
' keys. The rate counts the frames of each quarter second, so it shows what the machine manages. The work time of a
' frame ends here, just before Flip.
Sub DrawHud()
    Dim tick As Integer = Millisecs()
    Dim s As String = Thousands(ParticleCount())
    Dim x As Integer = 24
    If tick - lastTick >= 250 Then
        fps = framesSeen * 1000 \ (tick - lastTick)
        framesSeen = 0
        lastTick = tick
        If framesSeen > 0 Then Govern(workSum / framesSeen)
        workSum = 0
    End If
    workSum += tick - frameStart
    framesSeen += 1
    CameraOff
    TextSize 26
    DrawText 26, 20, "VOLCANO NIGHT", &H140804
    DrawText 24, 18, "VOLCANO NIGHT", &HFFD9A0
    TextSize 28
    DrawText 938 - Len(s) * 17, 16, s, &H140804
    DrawText 936 - Len(s) * 17, 14, s, &HFFF0D0
    TextSize 11
    DrawText 25, 50, "A 2D PARTICLE SHOWCASE", &H9A8AA8
    DrawText 870, 48, "PARTICLES", &HA89AB0
    If fps > 0 Then DrawText 870, 62, fps & " FPS", &H9AE0A8
    If stormOn Then
        Chip x, "STORM", &H8AA8FF
        x += 70
    End If
    If slowOn Then
        Chip x, "SLOW MOTION", &HB0FFD0
        x += 112
    End If
    If eruption > 0.05 Then Chip x, "ERUPTION", &HFF9A4A
    TextSize 12
    DrawText 24, 516, "CLICK / F  FIREWORK     SPACE  ERUPTION     D  STORM     S  SLOW MOTION     ESC  QUIT", &HA89CB8
End Sub

' SetAmp sets the density factor for the simulated time st: 1 until AMP_T0, then a ramp to AMP_MAX over AMP_SPAN
' seconds, never above the limit the governor allows.
Sub SetAmp()
    amp = Min(ampLimit, 1 + (AMP_MAX - 1) * Max(0.0, Min(1.0, (st - AMP_T0) / AMP_SPAN)))
End Sub

' Prewarm runs the effects for n steps of 0.1 s before the first picture, so the whole plume, the rain and the
' fireflies are already there when the night appears. Coarse steps are enough here and cost a sixth of fine ones. The
' wind clock runs along and starts again at 0, so the plume already has the bends of a gusty wind.
Sub Prewarm(n As Integer)
    Dim i As Integer
    For i = 1 To n
        st += 0.1
        UpdateEffects 0.1
        UpdateShow 0.1
        UpdateParticles 0.1
    Next
    st = 0
End Sub

Screen SW, SH
SetFPS 60
ampLimit = AMP_MAX
BuildScene
BuildRock
BuildEffects
BuildShow
Prewarm WARMUP
frameStart = Millisecs()
Do
    If KeyHit(KEY_ESCAPE) Then Exit Do
    If KeyHit(KEY_F) Then
        LaunchFirework camX + fwDX(fwNext), fwY(fwNext)
        fwNext = (fwNext + 1) Mod 6
    End If
    If KeyHit(KEY_SPACE) Then Erupt
    If KeyHit(KEY_D) Then stormOn = Not stormOn
    If KeyHit(KEY_S) Then slowOn = Not slowOn
    If MouseHit(1) Then LaunchFirework MouseX() + camX - HALFW, Max(70, Min(250, MouseY()))
    If MouseX() <> lastMX Or MouseY() <> lastMY Then
        lastMX = MouseX()
        lastMY = MouseY()
        PushAt lastMX + camX - HALFW, lastMY
    End If
    dt = Min(0.05, DeltaTime())
    If slowOn Then
        slow = Max(0.25, slow - dt * 2)
    Else
        slow = Min(1.0, slow + dt * 2)
    End If
    simDt = dt * slow
    st += simDt
    camX = 650 + 90 * Wave(st / 48 + 0.25)
    shakeX = 10 * shake * shake * (2 * Rand01() - 1)
    shakeY = 7 * shake * shake * (2 * Rand01() - 1)
    SetAmp
    UpdateEffects simDt
    UpdateShow simDt
    Relight
    UpdateParticles simDt
    Cls &H000000
    DrawSky
    DrawRidges
    DrawSmokeFx
    DrawSkyFx
    DrawPlumeFx
    DrawRock
    DrawLavaFx
    DrawShock
    DrawSea
    DrawRings
    DrawSteam
    DrawBoat
    DrawShore
    DrawFireflies
    DrawNearFx
    DrawOverlay
    DrawHud
    Flip
    frameStart = Millisecs()
Loop
