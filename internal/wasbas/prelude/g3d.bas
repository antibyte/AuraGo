' g3d.bas: the 3D classes of the prelude (P6 Part 0 section 5.4). Every member calls its builtin directly. No member
' is Overridable, so the L2 pipeline drops the members a program does not call.
Public Class Texture
    Private h As Integer
    Sub New(handle As Integer)
        h = handle
    End Sub
    Public Shared Function Load(path As String) As Texture
        Return New Texture(LoadTexture(path))
    End Function
    Public Shared Function FromImage(image As Integer) As Texture
        Return New Texture(CreateTexture(image))
    End Function
    ReadOnly Property Handle As Integer
        Get
            Return h
        End Get
    End Property
    Sub Repeat(u As Double, v As Double)
        TextureRepeat h, u, v
    End Sub
    Sub Free()
        FreeTexture h
    End Sub
End Class

Public Class Entity
    Protected h As Integer
    Sub New(handle As Integer)
        h = handle
    End Sub
    ReadOnly Property Handle As Integer
        Get
            Return h
        End Get
    End Property
    Sub Position(x As Double, y As Double, z As Double, Optional global As Boolean = False)
        PositionEntity h, x, y, z, global
    End Sub
    Sub Move(x As Double, y As Double, z As Double)
        MoveEntity h, x, y, z
    End Sub
    Sub Forward(distance As Double)
        MoveEntity h, 0, 0, -distance
    End Sub
    Sub Rotate(p As Double, y As Double, r As Double)
        RotateEntity h, p, y, r
    End Sub
    Sub Turn(p As Double, y As Double, r As Double)
        TurnEntity h, p, y, r
    End Sub
    Sub Scale(x As Double, y As Double, z As Double)
        ScaleEntity h, x, y, z
    End Sub
    Sub PointAt(target As Entity)
        PointEntity h, target.Handle
    End Sub
    Sub Face(x As Double, y As Double, z As Double)
        LookAt h, x, y, z
    End Sub
    Sub Parent(p As Entity, Optional keepWorld As Boolean = True)
        Dim ph As Integer = 0
        If p IsNot Nothing Then ph = p.Handle
        EntityParent h, ph, keepWorld
    End Sub
    Sub Show()
        ShowEntity h
    End Sub
    Sub Hide()
        HideEntity h
    End Sub
    Sub Free()
        FreeEntity h
    End Sub
    ReadOnly Property X As Double
        Get
            Return EntityX(h)
        End Get
    End Property
    ReadOnly Property Y As Double
        Get
            Return EntityY(h)
        End Get
    End Property
    ReadOnly Property Z As Double
        Get
            Return EntityZ(h)
        End Get
    End Property
    ReadOnly Property Pitch As Double
        Get
            Return EntityPitch(h)
        End Get
    End Property
    ReadOnly Property Yaw As Double
        Get
            Return EntityYaw(h)
        End Get
    End Property
    ReadOnly Property Roll As Double
        Get
            Return EntityRoll(h)
        End Get
    End Property
    Function WorldX() As Double
        Return EntityX(h, True)
    End Function
    Function WorldY() As Double
        Return EntityY(h, True)
    End Function
    Function WorldZ() As Double
        Return EntityZ(h, True)
    End Function
    Function DistanceTo(other As Entity) As Double
        Return EntityDistance(h, other.Handle)
    End Function
    Function Child(name As String) As Entity
        Return New Entity(FindChild(h, name))
    End Function
    Sub SetColor(c As Integer)
        EntityColor h, c
    End Sub
    Sub SetPBR(m As Double, r As Double)
        EntityPBR h, m, r
    End Sub
    Sub SetEmissive(c As Integer, Optional i As Double = 1)
        EntityEmissive h, c, i
    End Sub
    Sub SetAlpha(a As Double)
        EntityAlpha h, a
    End Sub
    Sub SetTexture(t As Texture, Optional slot As String = "color")
        Dim th As Integer = 0
        If t IsNot Nothing Then th = t.Handle
        EntityTexture h, th, slot
    End Sub
    Sub SetShadows(cast As Boolean, Optional receive As Boolean = True)
        EntityShadow h, cast, receive
    End Sub
    Sub Body(kind As String, shape As String, Optional mass As Double = 1)
        AddBody h, kind, shape, mass
    End Sub
    Sub Push(x As Double, y As Double, z As Double)
        ApplyImpulse h, x, y, z
    End Sub
    Sub Velocity(x As Double, y As Double, z As Double)
        SetVelocity h, x, y, z
    End Sub
    ReadOnly Property VX As Double
        Get
            Return VelocityX(h)
        End Get
    End Property
    ReadOnly Property VY As Double
        Get
            Return VelocityY(h)
        End Get
    End Property
    ReadOnly Property VZ As Double
        Get
            Return VelocityZ(h)
        End Get
    End Property
    ReadOnly Property Sleeping As Boolean
        Get
            Return BodySleeping(h)
        End Get
    End Property
    Sub Emit(sound As Integer, Optional volume As Double = 1, Optional pitch As Double = 1, Optional looped As Boolean = False)
        EmitSound sound, h, volume, pitch, looped
    End Sub
End Class

Public Class Mesh
    Inherits Entity
    Sub New(handle As Integer)
        MyBase.New(handle)
    End Sub
    Public Shared Function Cube() As Mesh
        Return New Mesh(CreateCube())
    End Function
    Public Shared Function Sphere(Optional segments As Integer = 24) As Mesh
        Return New Mesh(CreateSphere(segments))
    End Function
    Public Shared Function Cylinder(Optional segments As Integer = 24) As Mesh
        Return New Mesh(CreateCylinder(segments))
    End Function
    Public Shared Function Cone(Optional segments As Integer = 24) As Mesh
        Return New Mesh(CreateCone(segments))
    End Function
    Public Shared Function Plane(Optional divisions As Integer = 1) As Mesh
        Return New Mesh(CreatePlane(divisions))
    End Function
    Public Shared Function Torus(Optional thickness As Double = 0.25, Optional segments As Integer = 32) As Mesh
        Return New Mesh(CreateTorus(thickness, segments))
    End Function
    Public Shared Function Load(path As String) As Mesh
        Return New Mesh(LoadMesh(path))
    End Function
    Public Shared Function Build() As Mesh
        Return New Mesh(CreateMesh())
    End Function
    Function Vertex(x As Double, y As Double, z As Double, Optional u As Double = 0, Optional v As Double = 0) As Integer
        Return AddVertex(h, x, y, z, u, v)
    End Function
    Sub Triangle(a As Integer, b As Integer, c As Integer)
        AddTriangle h, a, b, c
    End Sub
    Function Copy() As Mesh
        Return New Mesh(CopyEntity(h))
    End Function
    Sub Play(clip As Integer, Optional speed As Double = 1)
        Animate h, clip, speed
    End Sub
    Sub PlayNamed(name As String, Optional speed As Double = 1, Optional looping As Boolean = True)
        PlayAnimation h, name, speed, looping
    End Sub
    Function ClipName(index As Integer) As String
        Return AnimationName(h, index)
    End Function
    ReadOnly Property Playing As Boolean
        Get
            Return AnimationPlaying(h)
        End Get
    End Property
End Class

Public Class Camera3D
    Inherits Entity
    Sub New(Optional fov As Double = 60)
        MyBase.New(CreateCamera(fov))
    End Sub
    Sub Zoom(fov As Double)
        CameraFOV h, fov
    End Sub
    Sub Range(near As Double, far As Double)
        CameraRange h, near, far
    End Sub
    Sub Ortho(height As Double)
        CameraOrtho h, height
    End Sub
    Function Pick(x As Double, y As Double) As Integer
        Return CameraPick(h, x, y)
    End Function
    Sub Render()
        RenderWorld h
    End Sub
    Sub Listen()
        SoundListener h
    End Sub
End Class

Public Class Light
    Inherits Entity
    Sub New(kind As String, Optional color As Integer = &HFFFFFF, Optional intensity As Double = -1)
        MyBase.New(CreateLight(kind, color, intensity))
    End Sub
    Sub Tint(color As Integer, intensity As Double, Optional ground As Integer = 0)
        LightColor h, color, intensity, ground
    End Sub
    Sub Reach(distance As Double)
        LightRange h, distance
    End Sub
    Sub Cone(angle As Double, Optional penumbra As Double = 0.2)
        LightCone h, angle, penumbra
    End Sub
    Sub CastShadows(Optional size As Integer = 1024, Optional range As Double = 20)
        LightShadow h, True, size, range
    End Sub
End Class

Public Class Material
    Public Color As Integer = &HFFFFFF
    Public Metalness As Double = 0
    Public Roughness As Double = 0.5
    Public Emissive As Integer = 0
    Public Glow As Double = 1
    Public Alpha As Double = 1
    Public Map As Texture = Nothing
    Sub New()
    End Sub
    Sub ApplyTo(e As Entity)
        Dim th As Integer = 0
        If Me.Map IsNot Nothing Then th = Me.Map.Handle
        EntityColor e.Handle, Me.Color
        EntityPBR e.Handle, Me.Metalness, Me.Roughness
        EntityEmissive e.Handle, Me.Emissive, Me.Glow
        EntityAlpha e.Handle, Me.Alpha
        EntityTexture e.Handle, th
    End Sub
End Class
