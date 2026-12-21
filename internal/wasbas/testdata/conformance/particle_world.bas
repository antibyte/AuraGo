' particle_world: wind, attractor, ground and wall zones, bounce, stick and die, OnDeath and OnHit counts, zone errors
Dim i, z, hits As Integer
Sub Show(n As Integer, title As String, em As Integer)
    Dim k As Integer
    For k = 1 To n
        UpdateParticles 0.05
    Next
    Print title & " " & ParticleCount(em) & " hits " & ParticleCount(hits)
End Sub
Function Fresh(cap As Integer, x As Double, y As Double, speed As Double, heading As Double, life As Double, zf As Double, burst As Integer) As Integer
    Dim h As Integer = CreateParticles(cap)
    ParticleRate h, 0, life
    ParticleMotion h, speed, heading, 0, 0, 0, 0
    ParticleDrag h, 0, zf
    ParticlePosition h, x, y, True
    ParticleBurst h, burst
    Return h
End Function
hits = Fresh(1000, 0, 0, 0, 0, 1000, 0, 0)
Dim wind As Integer = ParticleWind(0, 0, 150, -50, 100, 300)
Dim pull As Integer = ParticleAttractor(0, 0, 100, 4000)
Dim ground As Integer = ParticleGround(98)
z = ParticleWall(495, -10, 30, 20)
z = ParticleWall(758, -50, 20, 100)
z = ParticleWall(660, -50, 20, 100)
ParticleZoneForce wind, 0, 400
MoveParticleZone pull, 500, 0
' rain falls at 100 px/s, ignores the zones (factor 0) and dies on the ground: two hit particles each
Dim rain As Integer = Fresh(50, 0, 0, 100, 90, 1000, 0, 10)
ParticleCollide rain, "die"
ParticleOnHit rain, hits, 2
Show 19, "rain", rain
Show 1, "rain", rain
' a leaf at rest is blown down by the wind and sticks on the ground: one hit at 280 px/s
Dim leaf As Integer = Fresh(10, 200, 0, 0, 0, 1000, 1, 1)
ParticleCollide leaf, "stick"
ParticleOnHit leaf, hits, 1
Show 13, "leaf", leaf
Show 11, "leaf", leaf
' dust at rest is pulled towards the attractor into the wall around it and dies there
Dim dust As Integer = Fresh(10, 450, 0, 0, 0, 1000, 1, 5)
ParticleCollide dust, "die"
Show 3, "dust", dust
Show 1, "dust", dust
' a ball bounces off two walls at 100 and 50 px/s (two hits) and rests when it comes back at 25 px/s
Dim ball As Integer = Fresh(10, 700, 0, 100, 0, 1000, 1, 1)
ParticleCollide ball, "bounce", 0.5, 0
ParticleOnHit ball, hits, 1
Show 12, "ball", ball
Show 120, "ball", ball
' a crackle bursts two copies of itself at each death of age until its 16 places are full
Dim crackle As Integer = Fresh(16, 0, -500, 0, 0, 0.22, 1, 1)
ParticleOnDeath crackle, crackle, 2
For i = 1 To 6
    Show 5, "crackle", crackle
Next
Print "all " & ParticleCount()
Try
    ParticleBurst ground, 1
Catch ex As RuntimeError
    Print "zone as emitter " & ex.Number & " line " & ex.Line
End Try
Try
    MoveParticleZone rain, 1, 1
Catch ex As RuntimeError
    Print "emitter as zone " & ex.Number & " line " & ex.Line
End Try
Try
    For i = 1 To 70
        z = ParticleGround(5000)
    Next
Catch ex As RuntimeError
    Print "zones " & (i - 1) & " then " & ex.Number & " line " & ex.Line
End Try
FreeParticleZone z
z = ParticleGround(5000)
Print "freed zone slot reused"
