' g3d_model: the model results of P6 section 6.3: picks, projections, asset loads, FindChild, physics and positional sound
Sub P(t As String, v As Double)
    Print t & " " & CLng(v * 1000)
End Sub
Dim cam As Integer = CreateCamera(70)
Dim cube As Integer = CreateCube()
PositionEntity cube, 0, 0, -5
Print "pick " & CameraPick(cam, 320, 180) & " " & PickedEntity()
P "picked", PickedX() + PickedY() + PickedZ()
CameraProject cam, 1, 2, -3
P "projected", ProjectedX() + ProjectedY()
Dim kid As Integer = FindChild(cube, "Wheel")
Print "child " & kid & " " & FindChild(cube, "WHEEL") & " clips " & AnimationCount(cube)
Animate cube, 0
Dim spot As String = "assets/ship.glb"
Try
    Print LoadMesh(spot)
Catch e As RuntimeError
    Print "mesh " & e.Number
End Try
spot = "assets/ship.fbx"
Try
    Print LoadMesh(spot)
Catch e As RuntimeError
    Print "fbx " & e.Number
End Try
spot = "assets/wood.png"
Try
    Print LoadTexture(spot)
Catch e As RuntimeError
    Print "texture " & e.Number
End Try
PhysicsGravity 0, -1.62, 0
AddBody cube, "dynamic", "box", 2
SetVelocity cube, 1.5, -2, 0.25
ApplyImpulse cube, 0, 10, 0
PhysicsStep 0.5
P "vx", VelocityX(cube)
P "vy", VelocityY(cube)
P "vz", VelocityZ(cube)
If BodySleeping(cube) Then Print "sleeping" Else Print "awake"
Print "contacts " & CollisionCount()
Try
    Print CollisionA(0)
Catch e As RuntimeError
    Print "collision " & e.Number
End Try
Try
    AddBody kid, "static", "box"
Catch e As RuntimeError
    Print "child body " & e.Number
End Try
RemoveBody cube
Try
    P "removed", VelocityX(cube)
Catch e As RuntimeError
    Print "no body " & e.Number
End Try
Try
    EmitSound 1, cube
Catch e As RuntimeError
    Print "sound " & e.Number
End Try
SoundListener cube
SoundListener 0
Try
    SoundListener 99
Catch e As RuntimeError
    Print "listener " & e.Number
End Try
