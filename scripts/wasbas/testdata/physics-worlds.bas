' Exercise both solvers in one compiled program. Each world must advance independently.
PhysicsScene3D
Dim pad As Integer = Floor2D(240, 260, 480)
Dim orb As Integer = Ball2D(240, 45, 18)
Dim deck As Integer = Floor3D(0)
Dim crate As Integer = Box3D(0, 3, 0, 1, 1, 1)
Dim tile As Integer = CreateImage(48, 24)
SetFrames tile, 24, 24
For row As Integer = 2 To 21
    For col As Integer = 28 To 43
        SetPixel tile, col, row, &HF0C044
    Next
Next
Dim badge As New Sprite2D(tile, 80, 32)
badge.Frame = 1
badge.Scale(-2, 1)
badge.Rotate(90)
Physics2D badge
LockRotation2D badge.Body
Dim model As Mesh = Mesh.Cylinder()
model.Position(3, 5, 0)
Physics3D model
Dim photo As Integer = Physics2D(tile, 400, 40, 1, "circle")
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
If Abs(badge.Y - 234) < 1 AndAlso Abs(badge.Angle - 90) < 0.1 AndAlso Touching2D(badge.Body, pad) Then Print "sprite"
If Abs(BodyY2D(photo) - 238) < 1 AndAlso Abs(model.Y - 0.5) < 0.05 Then Print "image and model"
RemoveBody2D badge.Body
Physics2D badge, -1
badge.Position(72, 81)
PhysicsStep2D
If BodyX2D(badge.Body) = 72 Then Print "kinematic"
ClearPhysics2D
If badge.Body = 0 Then Print "detached"
Try
    RemoveBody2D orb
Catch e As RuntimeError
    If e.Number = 5 Then Print "freed"
End Try
