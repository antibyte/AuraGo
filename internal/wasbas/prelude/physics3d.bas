Public Function Physics3D(target As Integer, Optional mass As Double = 1, Optional shape As String = "auto") As Integer
    If mass = 0 Then
        AddBody target, "static", shape
    ElseIf mass = -1 Then
        AddBody target, "kinematic", shape
    Else
        If Not (mass > 0 AndAlso mass <= 1e12) Then __Raise(5)
        AddBody target, "dynamic", shape, mass
    End If
    Return target
End Function

Public Function Physics3D(target As Entity, Optional mass As Double = 1, Optional shape As String = "auto") As Integer
    If target Is Nothing Then __Raise(5)
    Return Physics3D(target.Handle, mass, shape)
End Function

' These factories return normal top-level entities. Geometry and collider
' dimensions agree because the scale is applied before AddBody.
Private Function __Solid3D(shape As String, x As Double, y As Double, z As Double, w As Double, h As Double, depth As Double, mass As Double, tint As Integer) As Integer
    If Not (w > 0 AndAlso h > 0 AndAlso depth > 0 AndAlso w <= 1e12 AndAlso h <= 1e12 AndAlso depth <= 1e12) Then __Raise(5)
    If Not ((mass >= 0 OrElse mass = -1) AndAlso mass <= 1e12 AndAlso Abs(x) <= 1e12 AndAlso Abs(y) <= 1e12 AndAlso Abs(z) <= 1e12) Then __Raise(5)
    Dim obj As Integer
    If shape = "sphere" Then
        obj = CreateSphere(24)
    ElseIf shape = "cylinder" Then
        obj = CreateCylinder(24)
    Else
        obj = CreateCube()
    End If
    ScaleEntity obj, w, h, depth
    PositionEntity obj, x, y, z
    EntityColor obj, tint
    Return Physics3D(obj, mass, shape)
End Function

Public Function Box3D(x As Double, y As Double, z As Double, w As Double, h As Double, depth As Double, Optional mass As Double = 1, Optional tint As Integer = &H45D9CD) As Integer
    Return __Solid3D("box", x, y, z, w, h, depth, mass, tint)
End Function

Public Function Ball3D(x As Double, y As Double, z As Double, radius As Double, Optional mass As Double = 1, Optional tint As Integer = &H45D9CD) As Integer
    Return __Solid3D("sphere", x, y, z, radius * 2, radius * 2, radius * 2, mass, tint)
End Function

Public Function Cylinder3D(x As Double, y As Double, z As Double, radius As Double, h As Double, Optional mass As Double = 1, Optional tint As Integer = &H45D9CD) As Integer
    Return __Solid3D("cylinder", x, y, z, radius * 2, h, radius * 2, mass, tint)
End Function

' The newest camera becomes the default for RenderWorld.
Public Sub PhysicsScene3D(Optional screenW As Integer = 960, Optional screenH As Integer = 576)
    Screen screenW, screenH
    WorldClearColor &H192946
    Dim cam As Integer = CreateCamera(45)
    PositionEntity cam, 5, 5, 10
    LookAt cam, 0, 1.8, 0
    Dim lamp As Integer = CreateLight("hemisphere", &HE4EEFF, 1.3)
    LightColor lamp, &HE4EEFF, 1.3, &H837F98
    lamp = CreateLight("directional", &HFFF1CA, 2)
    PositionEntity lamp, -5, 9, 5
    LookAt lamp, 0, 0, 0
End Sub

Public Sub PhysicsFrame3D()
    PhysicsStep
    RenderWorld
    Flip
End Sub

Public Function Floor3D(y As Double, Optional width As Double = 20, Optional depth As Double = 20, Optional tint As Integer = &H354464) As Integer
    Return Box3D(0, y - 0.1, 0, width, 0.2, depth, 0, tint)
End Function
