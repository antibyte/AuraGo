' particle_presets: each of the eight presets for 60 updates of 1/60 s above a ground, with a burst for the burst-only ones
Dim names() As String
names = {"fire", "smoke", "EXPLOSION", "sparks", "embers", "Rain", "snow", "magic"}
Dim i, k, e, half As Integer
Dim gnd As Integer = ParticleGround(300)
For i = 0 To 7
    e = ParticlePreset(names(i), 320, 180)
    If i = 2 Or i = 3 Then ParticleBurst e, 120
    For k = 1 To 60
        UpdateParticles 1 / 60
        If k = 30 Then half = ParticleCount(e)
    Next
    Print names(i) & " " & half & " " & ParticleCount(e)
    FreeParticles e
Next
Try
    e = ParticlePreset("lava", 0, 0)
Catch ex As RuntimeError
    Print "unknown preset " & ex.Number & " line " & ex.Line
End Try
Try
    e = ParticlePreset("fire", 0, 0, 0)
Catch ex As RuntimeError
    Print "scale 0 " & ex.Number & " line " & ex.Line
End Try
e = ParticlePreset("Fire", 320, 180, 2)
For k = 1 To 30
    UpdateParticles 1 / 60
Next
Print "fire x2 " & ParticleCount(e)
FreeParticleZone gnd
