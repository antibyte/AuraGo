' Breakwater | Knock the blocks off the sea wall with as few shots as possible.
' All physical shapes are ordinary entities, so the usual 3D commands still work.
Const FOAM = &HB7FFEA
Const SUN = &HFFBA53
Dim cam, shots, fallen, projectile, blocks(34) As Integer
Dim targetX As Double
Dim stone() As Integer = {&H277D96, &H34BBAF, &HC8E9CC, &HFDA95F, &HFB6753}

Sub BuildPier()
    ClearWorld
    WorldClearColor &H192946
    WorldFog &H283F61, 14, 33
    WorldBloom 0.15, 0.24, 0.94
    cam = CreateCamera(41)
    PositionEntity cam, 0, 5.3, 13
    LookAt cam, 0, 1.65, 0
    Dim lamp As Integer = CreateLight("hemisphere", &HCEE7FF, 1.55)
    LightColor lamp, &HCEE7FF, 1.55, &H626184
    lamp = CreateLight("directional", &HFFF1CA, 2.2)
    PositionEntity lamp, -5, 9, 5
    LookAt lamp, 0, 0, 0
    WorldShadows True
    LightShadow lamp, True, 1024, 14
    Dim deck As Integer = Floor3D(0, 13, 10, &H264665)
    EntityShadow deck, False, True
    ' The sea and illuminated lane markings are just scenery.
    Dim sea As Integer = CreateCube()
    ScaleEntity sea, 80, 0.1, 80
    PositionEntity sea, 0, -2.3, 0
    EntityColor sea, &H16758B
    ' Distant sunset and reflections beyond the pier.
    Dim sun As Integer = CreateSphere(48)
    ScaleEntity sun, 3.8, 3.8, 3.8
    PositionEntity sun, -11.2, 2.4, -13
    EntityColor sun, &HFF8652
    EntityEmissive sun, &HFF8542, 1.6
    For n As Integer = 0 To 38
        Dim wave As Integer = CreateCube()
        ScaleEntity wave, 0.52 + (n Mod 5) * 0.26, 0.015, 0.085
        PositionEntity wave, ((n * 17) Mod 33) - 16, -2.235, -15 + (n Mod 13) * 1.24
        EntityColor wave, &H47B6CC
        EntityEmissive wave, &H51B1CB, 0.25
    Next
    For n As Integer = -6 To 6
        Dim lane As Integer = CreateCube()
        ScaleEntity lane, 0.026, 0.01, 9.9
        PositionEntity lane, n, 0.004, 0
        EntityColor lane, &H468399
    Next
    For side As Integer = -1 To 1 Step 2
        Dim beacon As Integer = Cylinder3D(5.5 * side, 0.42, -4.1, 0.21, 0.84, 0, &H172E4B)
        EntityShadow beacon, True, True
        Dim tip As Integer = Ball3D(5.5 * side, 0.92, -4.1, 0.19, 0, SUN)
        EntityEmissive tip, SUN, 2
    Next
    For row As Integer = 0 To 4
        For col As Integer = 0 To 6
            Dim h As Integer = Box3D((col - 3) * 1.19, 0.418 + row * 0.84, -0.65, 1.14, 0.82, 0.78, 1, stone(row))
            EntityPBR h, 0.18, 0.38
            EntityShadow h, True, True
            BodyMaterial h, 0.44, 0.14
            blocks(row * 7 + col) = h
        Next
    Next
    projectile = 0
    shots = 0
    targetX = 0
End Sub

Sub Fire()
    If projectile > 0 Then FreeEntity projectile
    projectile = Ball3D(targetX, 1.91, 4.65, 0.42, 3.2, SUN)
    BodyCCD3D projectile
    BodyMaterial projectile, 0.34, 0.35
    EntityShadow projectile, True, True
    EntityEmissive projectile, SUN, 0.55
    SetVelocity projectile, 0, 1.2, -18
    SetSpin3D projectile, 60, 90, 0
    shots += 1
End Sub

Screen 960, 576
BuildPier
Do
    If KeyHit(KEY_ESCAPE) Then Exit Do
    Dim click As Boolean = MouseHit(1)
    If KeyHit(KEY_R) OrElse (click AndAlso MouseX() > 745 AndAlso MouseY() > 499) Then
        BuildPier
    Else
        If KeyDown(KEY_LEFT) Then targetX -= 4 * DeltaTime()
        If KeyDown(KEY_RIGHT) Then targetX += 4 * DeltaTime()
        If click Then targetX = (MouseX() - 480) / 57
        targetX = Max(-4.3, Min(4.3, targetX))
        If click OrElse KeyHit(KEY_SPACE) Then Fire
    End If
    PhysicsStep
    fallen = 0
    For n As Integer = 0 To 34
        If Abs(EntityZ(blocks(n)) + 0.65) > 0.7 Then fallen += 1
    Next
    RenderWorld cam
    Dim px As Double = 480 + targetX * 57
    Circle px, 250, 19, &HFFFFFF, False
    Circle px, 250, 4, &HFFFFFF
    SetAlpha 0.86
    Rect 0, 0, 960, 67, &H0A192D
    Rect 0, 510, 960, 66, &H0A192D
    SetAlpha 1
    TextSize 24
    DrawText 35, 20, "BREAKWATER", FOAM
    DrawText 432, 20, "MOVED  " & fallen & "/35", SUN
    DrawText 731, 20, "SHOTS  " & shots, &HFFF1D8
    TextSize 16
    DrawText 36, 534, "CLICK TO FIRE    /    LEFT + RIGHT TO AIM    /    SPACE TO FIRE", FOAM
    DrawText 780, 534, "RESET  [ R ]", SUN
    Flip
Loop
