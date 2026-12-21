' particle_faces: particles that start exactly on a ground or a wall face collide only when they move into the surface
' Every probe is a burst of 4 particles that start at rest on the surface. Gravity gives them 20 px/s (400) or 50 px/s
' (1000) after the first 0.05 s step. Each hit adds one particle to the counting emitter, so hits shows the contacts.
Dim live, hits As Integer
Sub Probe(title As String, x As Double, y As Double, gx As Double, gy As Double, mode As String, steps As Integer, more As Integer)
    Dim k As Integer
    live = CreateParticles(100)
    hits = CreateParticles(100)
    ParticleRate hits, 0, 1000
    ParticleMotion hits, 0, 0, 0, 0, 0, 0
    ParticleRate live, 0, 1000
    ParticleMotion live, 0, 0, 0, gx, gy, 0
    ParticleDrag live, 0, 0
    ParticleCollide live, mode, 1, 0
    ParticleOnHit live, hits, 1
    ParticlePosition live, x, y, True
    ParticleBurst live, 4
    For k = 1 To steps
        UpdateParticles 0.05
    Next
    Print title & " " & steps & " live " & ParticleCount(live) & " hits " & ParticleCount(hits)
    If more > 0 Then
        For k = 1 To more
            UpdateParticles 0.05
        Next
        Print title & " " & (steps + more) & " live " & ParticleCount(live) & " hits " & ParticleCount(hits)
    End If
    FreeParticles live
    FreeParticles hits
End Sub
Dim z As Integer
z = ParticleGround(100)
z = ParticleWall(1000, -600, 100, 100)
' ground y = 100: down is a contact, up and along the line are not
Probe "ground die down", 50, 100, 0, 400, "die", 1, 0
Probe "ground die up", 50, 100, 0, -400, "die", 1, 0
Probe "ground die along", 50, 100, 400, 0, "die", 1, 0
' bounce from the line: back above it after step 1, hit again on step 3 only when it was put above the line
Probe "ground bounce", 50, 100, 0, 1000, "bounce", 1, 2
' wall x 1000..1100, y -600..-500: a start on each face moving in is put back on its own side and bounces again
Probe "left face", 1000, -550, 1000, 0, "bounce", 1, 2
Probe "right face", 1100, -550, -1000, 0, "bounce", 1, 2
Probe "top face", 1050, -600, 0, 1000, "bounce", 1, 2
Probe "bottom face", 1050, -500, 0, -1000, "bounce", 1, 2
' sliding along a face, and a start inside, are no contact
Probe "slide left face", 1000, -550, 0, 400, "die", 1, 0
Probe "slide top face", 1050, -600, 400, 0, "die", 1, 0
Probe "slide bottom face", 1050, -500, -400, 0, "die", 1, 0
Probe "inside", 1050, -550, 400, 0, "die", 1, 0
