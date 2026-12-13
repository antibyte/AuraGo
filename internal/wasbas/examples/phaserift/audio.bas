' Phase Rift • Periapsis, an original ten-channel loop. ModRow follows
' the audio clock, independent of the graphics frame rate.
Import state

Dim song, sndBoom, sndSpark, sndHurt, sndWarp As Integer
Dim nextImpact As Double
Public Dim beat As Double

Public Sub InitAudio()
    song = LoadMod("assets/periapsis.mod")
    LoopSound song, 1.88
    SynthPatch 1, "pluck"
    SynthEnvelope 1, 3, 70, 0.06, 65
    SynthFilter 1, "lowpass", 1400, 0.65
    SynthPatch 2, "glass"
    SynthEnvelope 2, 6, 160, 0.15, 290
    SynthEffect 2, "delay", 0.18, 250
    SynthPatch 3, "bass"
    SynthEnvelope 3, 2, 100, 0.08, 65
    SynthFilter 3, "lowpass", 630, 1.2
    sndBoom = Bfxr("boom")
    sndSpark = Bfxr("spark")
    sndHurt = Bfxr("hurt")
    sndWarp = Bfxr("warp")
End Sub

Public Sub ToggleAudio()
    muted = Not muted
    If muted Then
        StopSound song
        StopSound sndBoom
        StopSound sndSpark
        StopSound sndHurt
        StopSound sndWarp
        SynthStop
        StopSpeech
    Else
        LoopSound song, 1.88
    End If
End Sub

Public Sub Announce(msg As String)
    If voiceOn AndAlso Not muted Then Speak msg, "en-US", 1.08, 1, 0.5
End Sub

Public Sub PlayPhaseShiftSfx()
    If muted Then Exit Sub
    Dim a As Integer = 69 + phase * 7
    PlaySound sndWarp, 0.075, 0, 0.7 + phase * 0.22
    SynthNote 2, a, 140, 0.24, -0.32
    SynthNote 2, 145 - a, 210, 0.19, 0.32, 75
End Sub

Public Sub PlayFireSfx(pan As Double)
    If muted Then Exit Sub
    SynthNote 1, 57 + phase * 7, 42, 0.14, pan * 0.7
    SynthNote 3, 45, 50, 0.12, pan * 0.5
End Sub

Public Sub PlayEnemyHitSfx(ent As Integer, killed As Boolean)
    If muted Then Exit Sub
    If killed Then
        EmitSound sndBoom, ent, 0.58, 0.81
        SynthNote 3, 33, 155, 0.25
    Else
        EmitSound sndSpark, ent, 0.24, 0.78
    End If
End Sub

Public Sub PlayGateSfx(ent As Integer, matched As Boolean)
    If muted Then Exit Sub
    If matched Then
        SynthNote 2, 69, 150, 0.2, -0.3
        SynthNote 2, 76, 195, 0.19, 0.3, 64
        SynthNote 2, 81, 200, 0.16, 0, 135
    Else
        EmitSound sndSpark, ent, 0.24, 0.64
    End If
End Sub

Public Sub PlayGrazeSfx(pan As Double)
    If Not muted Then SynthNote 1, 76, 42, 0.12, pan
End Sub

Public Sub PlayAbsorbSfx(pan As Double)
    If Not muted Then SynthNote 2, 69 + phase * 7, 165, 0.2, pan
End Sub

Public Sub PlayHurtSfx()
    If Not muted Then PlaySound sndHurt, 0.28, 0, 0.73
End Sub

Public Sub PlayOverdriveSfx()
    If muted Then Exit Sub
    PlaySound sndBoom, 0.33, 0, 0.72
    SynthNote 2, 57, 300, 0.29, -0.4
    SynthNote 2, 64, 370, 0.24, 0.4, 76
    SynthNote 2, 69, 430, 0.21, 0, 155
End Sub

Public Sub PlayShardBounceSfx(ent As Integer, impactSpeed As Double)
    If muted OrElse nextImpact > 0 Then Exit Sub
    nextImpact = 0.16
    EmitSound sndSpark, ent, Min(0.14, impactSpeed * 0.012), 0.8
End Sub

Public Sub UpdateAudio(stepDt As Double)
    nextImpact -= stepDt
    beat = 0
    If Not muted Then beat = 1.0 - (Max(0, ModRow(song)) Mod 4) * 0.25
    lvlRms += (SoundLevel(0) - lvlRms) * Min(1.0, stepDt * 14.0)
    lvlBass += (SoundLevel(1) - lvlBass) * Min(1.0, stepDt * 14.0)
    lvlMid += (SoundLevel(2) - lvlMid) * Min(1.0, stepDt * 12.0)
    lvlAir += (SoundLevel(3) - lvlAir) * Min(1.0, stepDt * 16.0)
End Sub

Public Sub StopAllAudio()
    SynthStop
    StopSpeech
    FreeSound song
    FreeSound sndBoom
    FreeSound sndWarp
    FreeSound sndSpark
    FreeSound sndHurt
End Sub
