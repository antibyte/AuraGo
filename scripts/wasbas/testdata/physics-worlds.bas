' Exercise both solvers in one compiled program. Each world must advance independently.
PhysicsScene3D
Dim pad As Integer = Floor2D(240, 260, 480)
Dim orb As Integer = Ball2D(240, 45, 18)
Dim deck As Integer = Floor3D(0)
Dim crate As Integer = Box3D(0, 3, 0, 1, 1, 1)
BodyMaterial2D orb, 0.3, 0
BodyMaterial3D crate, 0.3, 0
BodyCCD3D crate, True
Dim firstHit, secondHit As Boolean
For frame As Integer = 1 To 150
    PhysicsFrame2D
    If Collided2D(orb, pad) Then firstHit = True
    If frame = 30 AndAlso EntityY(crate) = 3 Then Print "independent"
    If frame > 30 Then
        PhysicsFrame3D
        If Collided3D(crate, deck) Then secondHit = True
    End If
Next
If firstHit AndAlso Abs(BodyY2D(orb) - 232) < 1 Then Print "2D settled"
If secondHit AndAlso Abs(EntityY(crate) - 0.5) < 0.05 Then Print "3D settled"
If RayCast2D(240, 0, 240, 360) = orb AndAlso RayCast3D(0, 6, 0, 0, -1, 0) = crate Then Print "rays"
ClearPhysics2D
Try
    RemoveBody2D orb
Catch e As RuntimeError
    If e.Number = 5 Then Print "freed"
End Try
