' particle_basics: emitters, rate and burst counts, update order, drawing, and the catchable errors 5 and 7 at the user's line
Dim a As Integer = CreateParticles(100)
Dim b As Integer = CreateParticles(50, -1)
Print "handles " & a & " " & b
ParticleRate a, 30, 0.12
ParticleMotion a, 40, 270, 30, 0, 50
ParticleShape a, "circle", 10
ParticleRate b, 0, 0.12
ParticleMotion b, 80, 0, 180, 0, 300, 0.5
ParticleLook b, RGB(255, 200, 40), RGB(80, 0, 0), 6, 2, RGB(255, 80, 0), 0.3
ParticleFade b, 1, 0, 0.2, 0.3
ParticleBlend b, 0
ParticleSpin b, -90, 90, True
ParticleDrag b, 1.5
ParticlePosition b, 160, 90, True
ParticleBurst b, 80
Print "burst " & ParticleCount(b) & " " & ParticleCount()
Dim k As Integer
For k = 1 To 5
    UpdateParticles 0.05
    DrawParticles
    Print "step " & k & " " & ParticleCount(a) & " " & ParticleCount(b) & " " & ParticleCount()
Next
ParticleBurstAt a, 50, 60, 30
Print "at " & ParticleCount(a)
FreeParticles a
Try
    ParticleBurst a, 5
Catch e As RuntimeError
    Print "freed " & e.Number & " " & e.Line & " " & e.File
End Try
Try
    ParticleBlend b, 3
Catch e As RuntimeError
    Print "range " & e.Number & " " & e.Line & " " & e.File
End Try
Try
    UpdateParticles(-2)
Catch e As RuntimeError
    Print "dt " & e.Number & " " & e.Line & " " & e.File
End Try
Try
    Dim bad As Integer = CreateParticles(10, 77)
    Print bad
Catch e As RuntimeError
    Print "image " & e.Number & " " & e.Line & " " & e.File
End Try
FreeParticles b
Dim big(5) As Integer
Dim i As Integer
Try
    For i = 0 To 5
        big(i) = CreateParticles(20000)
    Next
Catch e As RuntimeError
    Print "capacity " & e.Number & " " & e.Line & " " & e.File & " " & i
End Try
Print "big " & big(0) & " " & big(1) & " " & big(2) & " " & big(3) & " " & big(4) & " " & big(5) & " " & ParticleCount()
Print "done"
