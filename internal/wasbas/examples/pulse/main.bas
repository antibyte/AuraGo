' PULSE 128 / select Release for SIMD. Click inside the picture for sound.
' Space throws a shock wave. Drag to rotate. 1-4 select a scene. H hides
' the instruments, M toggles music, T switches between 1 and 8 banks.
' Enable the microphone in the IDE toolbar to modulate the field by voice.
' Music: two loops cut from Galactic Temple by yd (CC0), 22,050 Hz mono.
' https://opengameart.org/content/galactic-temple
Import engine
Import light
Import stage
Import scope

Dim t, dt, age, kick, bass, midBand, air, voice, mic, spin, pitch, blast As Double
Dim lastX, lastY, scene, track, songs(1), oldTick, tick, elapsed As Integer
Dim hidden, muted, dragging, simd As Boolean
Dim power, bump As Double
Dim epoch, samples, spent, rate, tenths, fps As Integer

Sub Music()
    If track > 0 Then StopSound track
    track = songs(scene Mod 2)
    If Not muted AndAlso track > 0 Then LoopSound track, 0.84
End Sub

Sub Jump(n As Integer)
    scene = n
    age = 0
    blast = 1
    spin = 0
    pitch = 0
    Music
End Sub

Sub Controls()
    If KeyHit(KEY_ESCAPE) Then End
    If KeyHit(KEY_1) Then Jump 0
    If KeyHit(KEY_2) Then Jump 1
    If KeyHit(KEY_3) Then Jump 2
    If KeyHit(KEY_4) Then Jump 3
    If KeyHit(KEY_SPACE) OrElse MouseHit(1) Then blast = 1
    If KeyHit(KEY_H) Then hidden = Not hidden
    If KeyHit(KEY_M) Then
        muted = Not muted
        Music
    End If
    If KeyHit(KEY_T) Then
        banks = 9 - banks
        epoch = tick
        samples = 0
        spent = 0
        fps = 0
    End If
    If MouseDown(1) Then
        If dragging Then
            spin += (MouseX() - lastX) * 0.006
            pitch = Max(-1.3, Min(1.3, pitch + (MouseY() - lastY) * 0.006))
        End If
        lastX = MouseX()
        lastY = MouseY()
        dragging = True
    Else
        dragging = False
    End If
End Sub

Screen 1280, 720
SetFPS 0
simd = SIMDActive()
MakeLight
Try
    songs(0) = LoadSound("assets/nova.wav")
    songs(1) = LoadSound("assets/halo.wav")
Catch missing As RuntimeError When missing.Number = 53
    ' Read-only gallery previews have no asset folder. Keep the visual show
    ' and the optional microphone available.
    muted = True
End Try
Music
oldTick = Millisecs()
epoch = oldTick
Do
    tick = Millisecs()
    dt = Max(0, Min(0.1, (tick - oldTick) / 1000.0))
    oldTick = tick
    t += dt
    age += dt
    If age >= 11.57143 Then Jump ((scene + 1) Mod 4)
    Controls
    mic = MicLevel()
    power = Min(1.0, SoundLevel() * 4.5)
    bump = Min(1.0, Max(0.0, mic) * 12 + Max(0.0, MicLevel(2) - 0.36))
    voice += (bump - voice) * Min(1.0, dt * 13)
    bass += (SoundLevel(1) - bass) * Min(1.0, dt * 12)
    midBand += (SoundLevel(2) - midBand) * Min(1.0, dt * 9)
    air += (SoundLevel(3) - air) * Min(1.0, dt * 16)
    kick = Max(kick - dt * 2.4, power * bass)
    blast = Max(0.0, blast - dt * 0.86)
    Solve t, Min(1.0, 0.2 + kick * 0.65 + voice)
    Paint scene, t, age, spin, pitch, kick, midBand, air, voice, blast
    ' Count only completed frames in the reported wall time interval.
    elapsed = tick - epoch
    If elapsed >= 800 AndAlso samples > 0 Then
        fps = CInt(samples * 1000.0 / elapsed)
        rate = CInt(samples * banks * 1048.576 / elapsed)
        tenths = CInt(spent * 10.0 / samples)
        samples = 0
        spent = 0
        epoch = tick
    End If
    If Not hidden Then
        Instruments scene, age, simd, fps, rate, tenths, mic, muted OrElse track = 0, bass, midBand, air
    End If
    samples += 1
    spent += kernelMs
    Flip
Loop
