' Phase Rift • camera-relative skies, basalt spires and a streaming causeway.
Import state

Public Dim cam, floorE As Integer
Dim cover, model, dawn, umbra, glow As Integer
Dim jet(1), flare As Integer
Dim deck(3), rail(3), pylons(3), markers(3) As Integer
Dim scrollZ As Double
Dim lastLookPhase As Integer = -1
Const SPAN = 48.0

Public Sub BuildTitle()
    cam = CreateCamera(53.13)
    CameraRange cam, 0.1, 350
    WorldExposure 1.08
    cover = LoadMesh("assets/cover.glb")
    PositionEntity cover, 0, 0, -18
    ScaleEntity cover, 32.01, 18.01, 1
    model = LoadMesh("assets/starling.glb")
    ScaleEntity model, 0.51, 0.51, 0.51
    Dim i, x, y As Integer
    Dim k As Double
    For i = 0 To 1
        jet(i) = CreatePivot()
        EntityParent jet(i), model, False
        PositionEntity jet(i), -4.5, 0, (i*2-1)*1.25
    Next
    flare = CreateImage(96,96)
    For y = 0 To 95
        For x = 0 To 95
            k = 1 - Sqr((x-47.5)^2 + (y-47.5)^2) / 47.5
            If k > 0 Then SetPixel flare,x,y,MixCol(0,&H26CFFF,k*k*k)
        Next
    Next
End Sub

Public Sub FlyTitle()
    Dim i, x, y As Integer
    PositionEntity model, Q(3.5 + 0.12 * Sin(t * 0.75)), Q(0.64 + 0.12 * Sin(t * 1.4)), -8
    RotateEntity model, Q(28 + 7 * Sin(t * 0.9)), Q(21 + 4 * Cos(t * 0.7)), Q(20 + Sin(t) * 3)
    RenderWorld cam
    SetBlend 1
    For i = 0 To 1
        CameraProject cam, EntityX(jet(i),True), EntityY(jet(i),True), EntityZ(jet(i),True)
        x = CInt(ProjectedX()) : y = CInt(ProjectedY())
        SetAlpha QA(0.55+0.38*lvlBass)
        DrawSprite flare,x,y,0,3.8
        SetAlpha 0.96
        DrawSprite flare,x,y,0,Q(1.3+0.23*Sin(t*21))
        Line x-39,y,x+62,y,&H68DDFF
        Circle x,y,4,&HDCFFFF
    Next
    SetAlpha 1
    SetBlend 0
End Sub

Public Sub CloseTitle()
    FreeImage flare
    FreeEntity cover
    FreeEntity model
End Sub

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
    If y1 <> y0 OrElse y2 <> y0 Then
        ' Separate normals for the reverse face. Reusing the front vertices
        ' here would cancel their normals during the mesh build.
        a = AddVertex(m, x0, y0, z0, 0, 0)
        b = AddVertex(m, x1, y1, z1, 1, 0)
        c = AddVertex(m, x2, y2, z2, 1, 1)
        d = AddVertex(m, x3, y3, z3, 0, 1)
        VertexColor m, a, col
        VertexColor m, b, col
        VertexColor m, c, col
        VertexColor m, d, col
        AddTriangle m, c, b, a
        AddTriangle m, d, c, a
    End If
End Sub

' One draw per material per segment. The rail, deck, rock and light geometry
' are separate so a phase change needs no new texture or geometry uploads.
Sub RoadStrip(m As Integer, x As Double, y As Double, w As Double, z As Double, d As Double, col As Integer)
    AddQuad m, x, y, z, x+w, y, z, x+w, y, z-d, x, y, z-d, col
End Sub

Sub BuildSector()
    Dim m, r, p, a, i, j, s As Integer
    Dim x, y, z, dx, tip, w As Double
    m = CreateMesh()
    r = CreateMesh()
    p = CreateMesh()
    a = CreateMesh()
    RoadStrip m, -12, 0, 24, 0, SPAN, &H202554
    For i = 0 To 11
        RoadStrip m, -11, 0.02, 22, -i*4, 0.055, &H414B88
    Next
    For s = -1 To 1 Step 2
        RoadStrip m, 4.2*s, 0.01, 0.06, 0, SPAN, &H4C5587
        RoadStrip m, 9.5*s, 0.01, 0.12, 0, SPAN, &H6175A6
        RoadStrip r, 10.1*s, 0.04, 0.22, 0, SPAN, &HFFFFFF
        RoadStrip r, 10.6*s, 0.04, 0.05, 0, SPAN, &HFFFFFF
        AddQuad m, 11*s, 0, 0, 14*s, 2.8, 0, 14*s, 2.8, -SPAN, 11*s, 0, -SPAN, &H414979
        For i = 0 To 11
            z = -i * 4
            RoadStrip m, 6.7*s, 0.018, 0.65, z-0.25, 3.6, &H34365B
            RoadStrip m, 6.9*s, 0.026, 0.12, z-0.35, 2.8, &H67669B
            RoadStrip a, 8.44*s, 0.032, 0.06, z-0.1, 0.5, &HFFFFFF
            RoadStrip m, 8.8*s, 0.026, 0.1, z, 4, &H686B9C
            RoadStrip m, 1.8*s, 0.02, 0.08, z, 1.5, &H435782
            RoadStrip r, 9*s, 0.03, 0.14, z, 1.9, &HFFFFFF
            AddQuad a, 11.6*s, 0.6, z, 12.8*s, 1.74, z - 0.7, 12.8*s, 1.74, z - 0.92, 11.6*s, 0.6, z - 0.22, &HFFFFFF
        Next
        For i = 0 To 7
            z = -i * 6
            x = s * (19 + NextRandom(10))
            y = 5 + NextRandom(12)
            w = 4 + NextRandom(4)
            tip = x + s * y * 0.32
            ' Silhouette, lit edge, then the narrow facet facing the road.
            AddQuad p, x-w, -2, z, x+w, -2, z, tip+w*0.5, y*0.68, z-2, tip, y, z-2, &H30336C
            dx = x - s*w
            AddQuad p, dx, -2, z-5, dx, -2, z, tip, y, z-2, tip-s*0.55, y-0.8, z-4, &H4C518F
            AddQuad a, dx, -2, z+0.02, dx+0.12, -2, z+0.02, tip+0.12, y, z-1.98, tip, y, z-1.98, &HFFFFFF
        Next
        For j = 0 To 2
            z = -16*j
            x = s*13.7
            AddQuad p, x, 0, z, x+1.6*s, 0, z, x+3*s, 7.8, z, x+1.4*s, 7, z, &H454976
            AddQuad r, x+0.4*s, 2, z+0.05, x+0.8*s, 2, z+0.05, x+1.6*s, 6, z+0.05, x+1.2*s, 6, z+0.05, &HFFFFFF
        Next
    Next
    EntityPBR m, 0.12, 0.74
    deck(0) = m : rail(0) = r : pylons(0) = p : markers(0) = a
    For i = 1 To 3
        deck(i) = CopyEntity(m)
        rail(i) = CopyEntity(r)
        pylons(i) = CopyEntity(p)
        markers(i) = CopyEntity(a)
    Next
    For i = 0 To 3
        EntityPickable deck(i), False
        EntityPickable rail(i), False
        EntityPickable pylons(i), False
        EntityPickable markers(i), False
    Next
End Sub

Public Sub ApplyPhaseLook()
    Dim i, accent As Integer
    If phase = 0 Then
        ShowEntity dawn : HideEntity umbra
        accent = &HFF5341
    Else
        ShowEntity umbra : HideEntity dawn
        accent = &H0099FF
    End If
    For i = 0 To 3
        EntityColor rail(i), &H07091A
        EntityEmissive rail(i), PhasePrimary(phase), 1.45
        EntityColor markers(i), &H141332
        EntityEmissive markers(i), accent, 0.56
    Next
    LightColor glow, accent, 54
    lastLookPhase = phase
End Sub

Public Sub ResetCourse()
    scrollZ = 0
    ApplyPhaseLook
End Sub

Public Sub CycleCamera()
    camMode = (camMode + 1) Mod 3
    If camMode = 0 Then
        CameraOrtho cam, 0
        CameraFOV cam, 53.13
    ElseIf camMode = 1 Then
        CameraOrtho cam, 0
        CameraFOV cam, 68
    Else
        CameraOrtho cam, 25
    End If
End Sub

Function SkyPlate(path As String) As Integer
    Dim e As Integer = LoadMesh(path)
    EntityParent e, cam, False
    EntityPickable e, False
    PositionEntity e, 0, 0, -240
    Return e
End Function

Public Sub BuildWorld()
    Dim sun, fill As Integer
    WorldClearColor &H050823
    WorldEnvironment 0.24
    WorldBloom 0.44, 0.32, 0.86
    PhysicsGravity 0, -18, 0
    sun = CreateLight("directional", &HFFF2DE, 1.6)
    RotateEntity sun, -35, 122, 0
    fill = CreateLight("hemisphere", &HB6C6FF, 1.35)
    LightColor fill, &HB6C6FF, 1.35, &H7A6EA5
    glow = CreateLight("point", &HFF5430, 32)
    LightRange glow, 14
    dawn = SkyPlate("assets/dawn.glb")
    umbra = SkyPlate("assets/umbra.glb")
    BuildSector
    floorE = CreatePlane(1)
    ScaleEntity floorE, 26, 1, 200
    PositionEntity floorE, 0, -0.05, -80
    HideEntity floorE
    AddBody floorE, "static", "box"
    BodyMaterial floorE, 0.45, 0.65
    bodyCount += 1
    SoundListener cam
End Sub

Public Sub UpdateWorld(stepDt As Double)
    Dim i As Integer
    Dim sx, sy, cx, cy, cz, z, h, focal, dy, slope, rise As Double
    If phase <> lastLookPhase Then ApplyPhaseLook
    scrollZ += speed * stepDt
    If scrollZ >= SPAN Then scrollZ -= SPAN
    For i = 0 To 3
        z = Q(scrollZ + 10 - i * SPAN)
        PositionEntity deck(i), 0, 0, z
        PositionEntity rail(i), 0, 0, z
        PositionEntity markers(i), 0, 0, z
        PositionEntity pylons(i), 0, 0, z
    Next
    sx = Sin(t * 37) * shake * 0.14
    sy = Cos(t * 43) * shake * 0.1
    cx = (shipX - 640) * 0.0022
    cy = 6.3 : cz = 3.5 : h = 240.2 : focal = 720
    If camMode = 1 Then
        cy = 4.1 : cz = -0.35 : h = 324 : focal = 533.72
    End If
    ' Inverse projection at the -6.5 m flight plane: the sprite, gate test
    ' and the origin of each 3D shot now share the same position.
    If camMode = 2 Then
        h = 25.02
        PositionEntity cam, Q(cx+sx), Q(22+sy), 12
        LookAt cam, Q(cx), 2.5, -12.75
        shipWorldX = cx + (shipX-640)*25/720
        shipWorldY = 22 - (18.5*19.5 + (shipY-360)*25/720*31.51) / 24.75
    Else
        slope = (shipY-360)/focal
        rise = 90/focal
        dy = (cz+6.5) * (slope+rise) / (1.0-slope*rise)
        shipWorldX = cx + (shipX-640) * ((cz+6.5) + dy*rise) / (focal*Sqr(1+rise*rise))
        shipWorldY = cy-dy
        PositionEntity cam, Q(cx+sx), Q(cy+sy), cz
        LookAt cam, Q(cx), Q(cy-rise*40), cz-40
    End If
    ScaleEntity dawn, Q(h*SW/SH), h, 1
    ScaleEntity umbra, Q(h*SW/SH), h, 1
    PositionEntity glow, Q(shipWorldX), 1.65, -7.5
End Sub
