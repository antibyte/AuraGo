' Phase Rift — world.bas: procedural 3D trench mesh, PBR textures, arches, sky, lights, cameras & Rapier deck.
Import state

Public Const SEG_LEN = 60.0
Public Const NUM_SEGS = 3
Public Const NUM_ARCHES = 12
Public Const ARCH_SPACING = 15.0

Public Dim cam, stars, floorE, shipPivot, shipCore, shipLight, pulseLight, sunLight, hemiLight As Integer
Public Dim scrollZ As Double
Dim trench(2) As Integer
Dim archPivot(11) As Integer
Dim archRing(11) As Integer
Dim archZ(11) As Double
Dim shipWingL, shipWingR As Integer
Dim lastLookPhase As Integer = -1

Function MakeCircuitTex() As Integer
    Dim img As Integer = CreateImage(128, 128)
    Dim x, y, c As Integer
    For y = 0 To 127
        For x = 0 To 127
            c = RGB(14, 18, 32)
            If x = 0 OrElse x = 127 OrElse y Mod 32 = 0 Then c = RGB(48, 150, 210)
            If (x >= 24 AndAlso x <= 26) OrElse (x >= 101 AndAlso x <= 103) Then c = RGB(80, 220, 255)
            If (x = 63 OrElse x = 64) AndAlso (y Mod 16 < 10) Then c = RGB(255, 190, 90)
            SetPixel img, x, y, c
        Next
    Next
    Dim tex As Integer = CreateTexture(img)
    TextureRepeat tex, 1.0, 4.0
    FreeImage img
    Return tex
End Function

Sub AddQuad(m As Integer, x0 As Double, y0 As Double, z0 As Double, x1 As Double, y1 As Double, z1 As Double, x2 As Double, y2 As Double, z2 As Double, x3 As Double, y3 As Double, z3 As Double, col As Integer)
    Dim a As Integer = AddVertex(m, x0, y0, z0, 0, 0)
    Dim b As Integer = AddVertex(m, x1, y1, z1, 1, 0)
    Dim c As Integer = AddVertex(m, x2, y2, z2, 1, 1)
    Dim d As Integer = AddVertex(m, x3, y3, z3, 0, 1)
    VertexColor m, a, col
    VertexColor m, b, col
    VertexColor m, c, col
    VertexColor m, d, col
    AddTriangle m, a, b, c
    AddTriangle m, a, c, d
End Sub

Function BuildTrenchSegment(tex As Integer) As Integer
    Dim m As Integer = CreateMesh()
    Dim cFloor As Integer = RGB(120, 140, 180)
    Dim cWall As Integer = RGB(160, 185, 225)
    Dim cRim As Integer = RGB(255, 200, 120)
    AddQuad m, -5.5, 0, 0, 5.5, 0, 0, 5.5, 0, -SEG_LEN, -5.5, 0, -SEG_LEN, cFloor
    AddQuad m, -8.5, 5.5, 0, -5.5, 0, 0, -5.5, 0, -SEG_LEN, -8.5, 5.5, -SEG_LEN, cWall
    AddQuad m, 5.5, 0, 0, 8.5, 5.5, 0, 8.5, 5.5, -SEG_LEN, 5.5, 0, -SEG_LEN, cWall
    AddQuad m, -14.0, 5.5, 0, -8.5, 5.5, 0, -8.5, 5.5, -SEG_LEN, -14.0, 5.5, -SEG_LEN, cRim
    AddQuad m, 8.5, 5.5, 0, 14.0, 5.5, 0, 14.0, 5.5, -SEG_LEN, 8.5, 5.5, -SEG_LEN, cRim
    EntityTexture m, tex
    EntityTexture m, tex, "emissive"
    EntityEmissive m, RGB(70, 130, 190), 0.75
    EntityPBR m, 0.35, 0.35
    EntityShadow m, False, True
    EntityPickable m, False
    Return m
End Function

Sub MakePost(parent As Integer, px As Double, py As Double, sx As Double, sy As Double, sz As Double)
    Dim p As Integer = CreateCube()
    ScaleEntity p, sx, sy, sz
    PositionEntity p, px, py, 0
    EntityColor p, RGB(44, 62, 92)
    EntityPBR p, 0.7, 0.25
    EntityParent p, parent, False
End Sub

Sub BuildArches()
    Dim i As Integer
    For i = 0 To NUM_ARCHES - 1
        archZ(i) = -12.0 - i * ARCH_SPACING
        archPivot(i) = CreatePivot()
        PositionEntity archPivot(i), 0, 0, Q(archZ(i))
        MakePost archPivot(i), -7.2, 3.6, 0.45, 7.2, 0.45
        MakePost archPivot(i), 7.2, 3.6, 0.45, 7.2, 0.45
        MakePost archPivot(i), 0.0, 7.3, 14.8, 0.4, 0.45
        archRing(i) = CreateTorus(0.08, 24)
        ScaleEntity archRing(i), 11.5, 8.5, 1.0
        PositionEntity archRing(i), 0, 3.8, 0
        EntityColor archRing(i), RGB(80, 220, 255)
        EntityEmissive archRing(i), RGB(80, 220, 255), 1.8
        EntityParent archRing(i), archPivot(i), False
        EntityPickable archRing(i), False
    Next
End Sub

Sub BuildStars()
    Dim i, col As Integer
    Dim sx, sy, sz, rad, ang As Double
    stars = CreatePoints(2.2)
    For i = 0 To 2399
        ang = NextRandom(6283) / 1000.0
        rad = 55.0 + NextRandom(110)
        sx = Cos(ang) * rad
        sz = Sin(ang) * rad
        sy = 8.0 + NextRandom(85)
        If i Mod 7 = 0 Then
            col = RGB(255, 200, 130)
        ElseIf i Mod 3 = 0 Then
            col = RGB(120, 230, 255)
        Else
            col = RGB(195, 165, 255)
        End If
        AddPoint stars, Q(sx), Q(sy), Q(sz), col
    Next
End Sub

Sub BuildWingman()
    shipPivot = CreatePivot()
    PositionEntity shipPivot, 0, 2.6, -6.0
    shipCore = CreateCone(12)
    ScaleEntity shipCore, 0.65, 1.8, 0.45
    RotateEntity shipCore, -90, 0, 0
    EntityColor shipCore, RGB(220, 240, 255)
    EntityPBR shipCore, 0.65, 0.22
    EntityEmissive shipCore, RGB(60, 220, 255), 1.4
    EntityShadow shipCore, True, False
    EntityParent shipCore, shipPivot, False

    shipWingL = CreateCube()
    ScaleEntity shipWingL, 1.8, 0.1, 0.7
    PositionEntity shipWingL, -0.75, 0, 0.25
    RotateEntity shipWingL, 0, 20, -10
    EntityColor shipWingL, RGB(42, 64, 98)
    EntityPBR shipWingL, 0.75, 0.3
    EntityParent shipWingL, shipPivot, False

    shipWingR = CreateCube()
    ScaleEntity shipWingR, 1.8, 0.1, 0.7
    PositionEntity shipWingR, 0.75, 0, 0.25
    RotateEntity shipWingR, 0, -20, 10
    EntityColor shipWingR, RGB(42, 64, 98)
    EntityPBR shipWingR, 0.75, 0.3
    EntityParent shipWingR, shipPivot, False
End Sub

Public Sub ApplyPhaseLook()
    Dim i As Integer
    Dim wire As Boolean = (phase = 1)
    Dim prim As Integer = PhasePrimary(phase)
    Dim acc As Integer = PhaseAccent(phase)
    If phase = 0 Then
        WorldSky RGB(6, 12, 34), RGB(26, 48, 92), RGB(12, 16, 36)
        WorldFogDensity RGB(20, 36, 74), 0.012
        WorldBloom 0.95, 0.55, 0.85
        LightColor sunLight, RGB(255, 220, 175), 2.1
        LightColor hemiLight, RGB(105, 180, 255), 1.2, RGB(28, 22, 46)
    Else
        WorldSky RGB(14, 4, 28), RGB(64, 18, 88), RGB(18, 6, 32)
        WorldFogDensity RGB(42, 12, 66), 0.015
        WorldBloom 1.25, 0.65, 0.75
        LightColor sunLight, RGB(215, 140, 255), 1.9
        LightColor hemiLight, RGB(255, 95, 215), 1.2, RGB(20, 8, 42)
    End If
    EntityEmissive shipCore, acc, 1.5
    LightColor shipLight, acc, 8.0
    LightColor pulseLight, prim, 6.0
    For i = 0 To NUM_SEGS - 1
        EntityWireframe trench(i), wire
        EntityEmissive trench(i), acc, 0.75
    Next
    For i = 0 To NUM_ARCHES - 1
        EntityWireframe archRing(i), wire
        EntityColor archRing(i), prim
    Next
    lastLookPhase = phase
End Sub

Public Sub CycleCamera()
    camMode = (camMode + 1) Mod 3
    If camMode = 0 Then
        CameraOrtho cam, 0
        CameraFOV cam, 62
    ElseIf camMode = 1 Then
        CameraOrtho cam, 0
        CameraFOV cam, 74
    Else
        CameraOrtho cam, 24
    End If
End Sub

Public Sub BuildWorld()
    Dim i, tex As Integer
    WorldClearColor RGB(6, 10, 26)
    WorldEnvironment 1.25
    WorldExposure 1.05
    WorldShadows True
    PhysicsGravity 0, -18.0, 0
    sunLight = CreateLight("directional", RGB(255, 220, 175), 2.1)
    RotateEntity sunLight, -42, 145, 0
    LightShadow sunLight, True, 1024, 36
    hemiLight = CreateLight("hemisphere", RGB(105, 180, 255), 1.2)
    shipLight = CreateLight("point", RGB(66, 240, 255), 8.0)
    LightRange shipLight, 18.0
    pulseLight = CreateLight("point", RGB(255, 194, 68), 6.0)
    LightRange pulseLight, 28.0

    tex = MakeCircuitTex()
    trench(0) = BuildTrenchSegment(tex)
    For i = 1 To NUM_SEGS - 1
        trench(i) = CopyEntity(trench(0))
    Next
    For i = 0 To NUM_SEGS - 1
        PositionEntity trench(i), 0, 0, Q(-i * SEG_LEN)
    Next

    floorE = CreatePlane(1)
    ScaleEntity floorE, 26.0, 1.0, 200.0
    PositionEntity floorE, 0, -0.05, -80.0
    HideEntity floorE
    AddBody floorE, "static", "box"
    BodyMaterial floorE, 0.45, 0.65
    bodyCount += 1

    BuildArches
    BuildStars
    BuildWingman
    cam = CreateCamera(62)
    CameraRange cam, 0.5, 220.0
    SoundListener cam
    ApplyPhaseLook
End Sub

Public Sub UpdateWorld(stepDt As Double)
    Dim i As Integer
    Dim zOff, glowPow, sx, sy, cx, cy, cz, lx, ly, lz As Double
    If phase <> lastLookPhase Then ApplyPhaseLook
    scrollZ += speed * stepDt
    zOff = scrollZ - Int(scrollZ / SEG_LEN) * SEG_LEN
    For i = 0 To NUM_SEGS - 1
        PositionEntity trench(i), 0, 0, Q(zOff - i * SEG_LEN)
    Next
    glowPow = 1.4 + CInt(lvlBass * 20) * 0.12 + phaseFlash * 1.4
    For i = 0 To NUM_ARCHES - 1
        archZ(i) += speed * stepDt
        If archZ(i) > 12.0 Then archZ(i) -= NUM_ARCHES * ARCH_SPACING
        PositionEntity archPivot(i), 0, 0, Q(archZ(i))
        EntityEmissive archRing(i), PhasePrimary(phase), Q(glowPow)
    Next
    RotateEntity stars, 0, Q(t * 2.4), Q(Sin(t * 0.25) * 4.0)
    shipWorldX = ClampD((shipX - 640.0) / 100.0, -4.6, 4.6)
    shipWorldY = ClampD(1.1 + (660.0 - shipY) / 115.0, 0.9, 5.6)
    PositionEntity shipPivot, Q(shipWorldX), Q(shipWorldY), -6.5
    RotateEntity shipPivot, Q(ClampD(-shipVY * 0.03, -18.0, 18.0)), Q(ClampD(-shipVX * 0.025, -20.0, 20.0)), Q(ClampD(-shipVX * 0.06, -34.0, 34.0))
    PositionEntity shipLight, Q(shipWorldX), Q(shipWorldY + 0.6), -6.5
    PositionEntity pulseLight, Q(shipWorldX * 0.4), Q(4.8 + Sin(t * 2.0) * 0.8), Q(-22.0 + phaseFlash * 8.0)

    sx = Sin(t * 37.0) * shake * 0.28
    sy = Cos(t * 43.0) * shake * 0.22
    If camMode = 0 Then
        cx = shipWorldX * 0.55 + sx : cy = 3.8 + (shipWorldY - 2.6) * 0.35 + sy : cz = 2.6
        lx = shipWorldX * 0.45 : ly = 2.6 + (shipWorldY - 2.6) * 0.4 : lz = -32.0
    ElseIf camMode = 1 Then
        cx = shipWorldX * 0.85 + sx : cy = shipWorldY + 0.85 + sy : cz = -3.4
        lx = shipWorldX * 0.6 : ly = shipWorldY * 0.8 + 0.8 : lz = -40.0
    Else
        cx = 11.5 + shipWorldX * 0.3 + sx : cy = 15.5 + sy : cz = 7.5
        lx = 0.0 : ly = 1.8 : lz = -22.0
    End If
    PositionEntity cam, Q(cx), Q(cy), Q(cz)
    LookAt cam, Q(lx), Q(ly), Q(lz)
End Sub
