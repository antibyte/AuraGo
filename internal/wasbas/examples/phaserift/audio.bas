' Phase Rift — audio.bas: 8-channel adaptive Synthwave, Bfxr 2D/3D SFX, SoundLevel FFT and speech.
Import state

Dim sndLaser, sndBoom, sndSpark, sndWarp, sndPower, sndChime, sndHurt, sndCoin As Integer
Dim stepClock As Double
Dim stepIdx, barIdx As Integer

Dim bassSolar() As Integer = {36, 36, 48, 36, 39, 39, 51, 39, 41, 41, 53, 41, 43, 43, 55, 43}
Dim bassVoid() As Integer = {36, 43, 36, 48, 38, 45, 38, 50, 39, 46, 39, 51, 43, 50, 43, 55}
Dim leadNotes() As Integer = {72, 75, 79, 82, 84, 79, 75, 74}
Dim padRoots() As Integer = {48, 51, 53, 55}

Public Sub InitAudio()
    SynthPatch 1, "bass"
    SynthEnvelope 1, 4, 150, 0.35, 90
    SynthFilter 1, "lowpass", 1150, 3.2
    SynthPatch 2, "kick"
    SynthPatch 3, "snare"
    SynthPatch 4, "hat"
    SynthPatch 5, "lead"
    SynthEnvelope 5, 8, 220, 0.42, 240
    SynthEffect 5, "delay", 0.32, 234
    SynthEffect 5, "chorus", 0.28, 0.8
    SynthPatch 6, "pad"
    SynthEnvelope 6, 140, 400, 0.65, 600
    SynthEffect 6, "phaser", 0.36, 0.4
    SynthPatch 7, "glass"
    SynthEffect 7, "reverb", 0.38
    SynthPatch 8, "pluck"
    SynthEffect 8, "autopan", 0.65, 0.35
    SynthEffect 0, "reverb", 0.22

    sndLaser = Bfxr("laser")
    sndBoom = Bfxr("boom")
    sndSpark = Bfxr("spark")
    sndWarp = Bfxr("warp")
    sndPower = Bfxr("powerup")
    sndChime = Bfxr("chime")
    sndHurt = Bfxr("hurt")
    sndCoin = Bfxr("coin")
End Sub

Public Sub ApplyPhaseAudio()
    If phase = 0 Then
        SynthFilter 1, "lowpass", 1150, 3.2
        SynthEffect 0, "reverb", 0.22
    Else
        SynthFilter 1, "lowpass", 520, 4.4
        SynthEffect 0, "reverb", 0.42
    End If
End Sub

Public Sub Announce(msg As String)
    If mode = 1 AndAlso voiceOn AndAlso Not muted Then Speak msg, "en-US", 1.12, 1.05, 0.65
End Sub

Public Sub PlayPhaseShiftSfx()
    If muted Then Exit Sub
    PlaySound sndWarp, 0.52, 0.0, 1.0 + phase * 0.24
    SynthNote 7, 72 + phase * 5, 220, 0.34, -0.35
    SynthNote 7, 79 + phase * 5, 260, 0.28, 0.35, 70
End Sub

Public Sub PlayFireSfx(pan As Double)
    If muted Then Exit Sub
    PlaySound sndLaser, 0.24, ClampD(pan, -1.0, 1.0), 1.05 + phase * 0.16
End Sub

Public Sub PlayEnemyHitSfx(ent As Integer, killed As Boolean)
    If muted Then Exit Sub
    If killed Then
        EmitSound sndBoom, ent, 1.15, 0.92 + (phase * 0.18)
        SynthNote 7, 84 + (combo Mod 5), 180, 0.24, 0.0
    Else
        EmitSound sndSpark, ent, 0.65, 1.2
    End If
End Sub

Public Sub PlayGateSfx(ent As Integer, matched As Boolean)
    If muted Then Exit Sub
    If matched Then
        EmitSound sndPower, ent, 1.1, 1.0 + phase * 0.15
        SynthNote 7, 79, 240, 0.32, -0.3
        SynthNote 7, 86, 260, 0.32, 0.3, 60
    Else
        EmitSound sndSpark, ent, 0.5, 0.72
    End If
End Sub

Public Sub PlayGrazeSfx(pan As Double)
    If muted Then Exit Sub
    PlaySound sndCoin, 0.26, ClampD(pan, -1.0, 1.0), 1.45
End Sub

Public Sub PlayAbsorbSfx(pan As Double)
    If muted Then Exit Sub
    PlaySound sndChime, 0.36, ClampD(pan, -1.0, 1.0), 1.15 + phase * 0.15
End Sub

Public Sub PlayHurtSfx()
    If muted Then Exit Sub
    PlaySound sndHurt, 0.65, 0.0, 0.92
End Sub

Public Sub PlayOverdriveSfx()
    If muted Then Exit Sub
    PlaySound sndPower, 0.72, 0.0, 1.28
    PlaySound sndBoom, 0.56, 0.0, 0.72
    SynthNote 5, 84, 520, 0.45, 0.0
    SynthNote 6, 60, 900, 0.4, 0.0
End Sub

Public Sub PlayShardBounceSfx(ent As Integer, impactSpeed As Double)
    If muted Then Exit Sub
    EmitSound sndChime, ent, Min(0.7, 0.12 + impactSpeed * 0.08), 1.35 + (ent Mod 5) * 0.12
End Sub

Public Sub UpdateAudio(stepDt As Double)
    Dim s, r, bassNote As Integer
    Dim seqGain As Double = 1.0
    If mode = 0 Then seqGain = 0.55
    If mode = 2 OrElse mode = 3 Then seqGain = 0.25

    lvlRms += (SoundLevel(0) - lvlRms) * Min(1.0, stepDt * 14.0)
    lvlBass += (SoundLevel(1) - lvlBass) * Min(1.0, stepDt * 14.0)
    lvlMid += (SoundLevel(2) - lvlMid) * Min(1.0, stepDt * 12.0)
    lvlAir += (SoundLevel(3) - lvlAir) * Min(1.0, stepDt * 16.0)

    If muted Then Exit Sub
    stepClock -= stepDt
    If stepClock <= 0 Then
        stepClock += 0.1171875 ' 128 BPM 16th-note pulse
        s = stepIdx Mod 16
        r = padRoots(barIdx Mod 4)

        If s Mod 4 = 0 Then SynthNote 2, 35, 190, 0.58 * seqGain
        If s = 4 OrElse s = 12 Then SynthNote 3, 52, 150, 0.3 * seqGain, -0.15
        If s Mod 2 = 1 Then SynthNote 4, 87, 45, 0.22 * seqGain, 0.35

        If phase = 0 Then bassNote = bassSolar(s) Else bassNote = bassVoid(s)
        SynthNote 1, bassNote, 105, 0.42 * seqGain

        If s = 0 Then
            SynthNote 6, r, 1600, 0.24 * seqGain, -0.3
            SynthNote 6, r + 7 + phase * 3, 1600, 0.2 * seqGain, 0.3
        End If
        If s Mod 2 = 0 Then
            SynthNote 8, r + 24 + ((s * 3 + barIdx) Mod 4) * 2, 95, 0.18 * seqGain
        End If
        If (mode = 1 OrElse mode = 0) AndAlso combo >= 2 AndAlso (s = 2 OrElse s = 6 OrElse s = 10 OrElse s = 14) Then
            SynthNote 5, leadNotes((s + barIdx) Mod 8) + phase * 3, 170, 0.24 * seqGain
        End If

        stepIdx += 1
        If stepIdx Mod 16 = 0 Then barIdx += 1
    End If
End Sub

Public Sub StopAllAudio()
    SynthStop
    StopSpeech
    FreeSound sndLaser
    FreeSound sndBoom
    FreeSound sndSpark
    FreeSound sndWarp
    FreeSound sndPower
    FreeSound sndChime
    FreeSound sndHurt
    FreeSound sndCoin
End Sub
