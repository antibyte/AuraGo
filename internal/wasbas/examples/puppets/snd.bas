' snd.bas - the sound design, kept under the voices: a low sea bed and a wind from the synth, a creaking curtain, thunder
' and a boom of the chest from Bfxr sounds placed on the stage, a bell chime for the island, a warm rising chord for
' the chest and soft plops for the marshmallows.
Import util

Dim thSnd, chSnd As Integer
Dim bedOn, windOn As Boolean

' BuildSounds sets the synth channels up: 1 the sea, 2 the wind, 3 the curtain, 4 the bell, 5 the chord, 6 the plops.
Public Sub BuildSounds()
    SynthPatch 1, "noise"
    SynthFilter 1, "lowpass", 240, 0.8
    SynthEnvelope 1, 2600, 0, 1, 2600
    SynthEffect 1, "tremolo", 0.5, 0.11
    SynthPatch 2, "noise"
    SynthFilter 2, "bandpass", 820, 1.6
    SynthEnvelope 2, 1800, 0, 1, 2200
    SynthEffect 2, "tremolo", 0.45, 0.35
    SynthPatch 3, "saw"
    SynthFilter 3, "lowpass", 520, 2
    SynthEnvelope 3, 120, 100, 0.7, 500
    SynthEffect 3, "tremolo", 0.6, 9
    SynthPatch 4, "bell"
    SynthEffect 4, "reverb", 0.35
    SynthPatch 5, "pad"
    SynthEnvelope 5, 600, 300, 0.7, 1400
    SynthEffect 5, "reverb", 0.3
    SynthPatch 6, "mallet"
    thSnd = Bfxr("boom")
    chSnd = Bfxr("powerup")
End Sub

' SeaBed starts or stops the low sea underneath everything.
Public Sub SeaBed(isOn As Boolean)
    If isOn AndAlso Not bedOn Then SynthNote 1, 45, 0, 0.2
    If Not isOn AndAlso bedOn Then SynthStop 1
    bedOn = isOn
End Sub

' Wind starts or stops the wind of the storm.
Public Sub Wind(isOn As Boolean)
    If isOn AndAlso Not windOn Then SynthNote 2, 60, 0, 0.18
    If Not isOn AndAlso windOn Then SynthStop 2
    windOn = isOn
End Sub

' Creak is the wooden voice of the curtain.
Public Sub Creak()
    SynthNote 3, 38, 900, 0.14
    SynthNote 3, 41, 700, 0.1, 0, 500
End Sub

' Thunder rumbles at the backdrop, low and wide.
Public Sub Thunder(at As Integer)
    EmitSound thSnd, at, 2.2, 0.5
End Sub

' Chime rings the island's bell, three notes up.
Public Sub Chime()
    SynthNote 4, 79, 600, 0.35
    SynthNote 4, 84, 600, 0.3, 0, 260
    SynthNote 4, 88, 900, 0.3, 0, 520
End Sub

' Treasure plays the warm rising chord and a soft boom at the chest.
Public Sub Treasure(at As Integer)
    SynthNote 5, 55, 1600, 0.4
    SynthNote 5, 59, 1500, 0.35, 0, 350
    SynthNote 5, 62, 1500, 0.35, 0, 700
    SynthNote 5, 67, 2200, 0.35, 0, 1050
    EmitSound chSnd, at, 0.5, 0.5
End Sub

' Plop is one soft marshmallow.
Public Sub Plop()
    SynthNote 6, 70 + NextRandom(14), 90, 0.22, (NextRandom(100) - 50) / 80.0
End Sub

' StopAllSound stops the loops (restart or the end).
Public Sub StopAllSound()
    SeaBed False
    Wind False
End Sub
