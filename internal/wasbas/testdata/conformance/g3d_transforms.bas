' g3d_transforms: positions, moves, turns, YXZ angles, parents and world reads of the 3D model, printed x1000
Sub P(t As String, v As Double)
    Print t & " " & CLng(v * 1000)
End Sub
Dim a As Integer = CreatePivot()
PositionEntity a, 1.5, -2, 0.25
P "pos x", EntityX(a)
P "pos y", EntityY(a)
P "pos z", EntityZ(a)
RotateEntity a, 0, 90, 0
MoveEntity a, 0, 0, -2
P "move x", EntityX(a)
P "move z", EntityZ(a)
TranslateEntity a, 0.5, 1, 0
P "translate x", EntityX(a)
P "translate y", EntityY(a)
TurnEntity a, 0, -60, 0
P "turn yaw", EntityYaw(a)
Dim b As Integer = CreateCube()
RotateEntity b, 0, 90, 0
TurnEntity b, 30, 0, 0
P "b pitch", EntityPitch(b)
P "b yaw", EntityYaw(b)
P "b roll", EntityRoll(b)
Dim c As Integer = CreateCube()
RotateEntity c, 30, 0, 0
TurnEntity c, 0, 90, 0
P "c pitch", EntityPitch(c)
P "c yaw", EntityYaw(c)
P "c roll", EntityRoll(c)
Dim hub As Integer = CreatePivot()
PositionEntity hub, 10, 0, 0
RotateEntity hub, 0, 90, 0
ScaleEntity hub, 2, 2, 2
Dim k As Integer = CreateSphere()
EntityParent k, hub, False
PositionEntity k, 0, 0, -1
P "child world x", EntityX(k, True)
P "child world z", EntityZ(k, True)
P "child local z", EntityZ(k)
PositionEntity k, 4, 1, 0, True
P "global x", EntityX(k, True)
P "global y", EntityY(k, True)
P "global z", EntityZ(k, True)
EntityParent k, 0
P "detached x", EntityX(k)
P "detached y", EntityY(k)
P "detached yaw", EntityYaw(k)
Dim q As Integer = CreatePivot()
PositionEntity q, 3, 4, 0
Dim r As Integer = CreatePivot()
P "distance", EntityDistance(q, r)
LookAt r, 1, 0, 0
P "look yaw", EntityYaw(r)
LookAt r, 0, -1, -1
P "look pitch", EntityPitch(r)
PointEntity r, q
P "point pitch", EntityPitch(r)
P "point yaw", EntityYaw(r)
