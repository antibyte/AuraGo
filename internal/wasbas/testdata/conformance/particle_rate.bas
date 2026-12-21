' particle_rate: births stay inside the frame when the rate lands on a whole number, so a particle never has a negative age
Dim rates() As Integer = {16, 22, 7}
Dim e, r, i As Integer
For r = 0 To 2
    e = CreateParticles(200)
    ParticleRate e, rates(r), 4.8
    ParticleMotion e, 20, 270, 30, 0, 0
    ParticleLook e, RGB(255, 200, 40), RGB(80, 0, 0), 10, 4
    ParticleFade e, 1, 0, 0.1, 0.2
    ParticlePosition e, 100, 100, True
    For i = 1 To 40
        UpdateParticles 1 / 60
        DrawParticles e
        If i = 15 OrElse i = 30 OrElse i = 40 Then Print "rate " & rates(r) & " frame " & i & " live " & ParticleCount(e)
    Next
    FreeParticles e
Next
