' scene.bas - the hall at golden hour: a low sun, a stone floor and a hammered gong made with SetPixel
' and CreateTexture, ramp A with the steel ball, the marble tower with ramp B, dust and spark emitters
Import layout

' EXPOSURE is the one exposure knob (CR-C7): 1 suits WorldSun; the screenshot review tunes it.
Public Const EXPOSURE = 1.1
Public Const SUNEL = 17
Public Const SUNAZ = 300
Public Const TRAY = 48
Public Const POOL = 16
Const SHADOWMAP = 2048

Public Dim cam, keyLight, floorE, gong, lamp, lantern, starter, dust, sparks As Integer
Public Dim marbleFirst, marbleLast As Integer
Public Dim trayM(TRAY) As Integer
Public Dim poolM(POOL) As Integer
Public Dim hasBody(80) As Boolean
Public Dim gongX, gongZ As Double
Public Dim towerYaw As Double = -10
Public Dim towerX, towerZ As Double
Dim tile, gongTile, unitCube As Integer
Dim fx, fz, fyaw As Double
Dim mmaster(8) As Integer
Dim walnut As Integer = RGB(84, 54, 38)
Dim maple As Integer = RGB(196, 152, 98)
Dim brass As Integer = RGB(214, 170, 90)
Dim jewels() As Integer = {RGB(200, 30, 50), RGB(40, 80, 220), RGB(30, 170, 90), RGB(240, 150, 30), RGB(150, 60, 200), RGB(40, 200, 210), RGB(235, 230, 220), RGB(28, 28, 34)}

' MakeTiles paints the 256 x 256 floor once: 2 x 2 tiles of warm stone, each within 5 percent of
' RGB(104, 90, 76), with a fine LCG grain and thin grout. One image covers 4 m, a tile is 2 m.
Public Sub MakeTiles()
    Dim x, y, g, n As Integer
    Dim tv(3) As Integer
    tile = CreateImage(256, 256)
    For n = 0 To 3
        tv(n) = 95 + NextRandom(11)
    Next
    For y = 0 To 255
        For x = 0 To 255
            g = NextRandom(7) - 3
            n = tv(x \ 128 + (y \ 128) * 2)
            If x Mod 128 < 3 OrElse y Mod 128 < 3 Then
                SetPixel tile, x, y, RGB(86 + g, 74 + g, 62 + g)
            Else
                SetPixel tile, x, y, RGB(104 * n \ 100 + g, 90 * n \ 100 + g, 76 * n \ 100 + g)
            End If
        Next
    Next
    MakeGong
End Sub

' MakeGong paints the 128 x 128 gong face: brass rings, a darker centre and edge, LCG noise.
Sub MakeGong()
    Dim x, y, d, f, n As Integer
    gongTile = CreateImage(128, 128)
    For y = 0 To 127
        For x = 0 To 127
            d = CInt(Sqr((x - 64) * (x - 64) + (y - 64) * (y - 64)))
            f = 92 + ((d \ 5) Mod 2) * 8
            If d < 12 Then f = 70
            If d > 58 Then f = 80
            n = NextRandom(15) - 7
            SetPixel gongTile, x, y, RGB(214 * f \ 100 + n, 170 * f \ 100 + n, 90 * f \ 100 + n)
        Next
    Next
End Sub

' PutLocal moves e to lx, ly, lz of the frame fx, fz turned by fyaw about Y.
Sub PutLocal(e As Integer, lx As Double, ly As Double, lz As Double)
    Dim c As Double = Cos(fyaw * D2R)
    Dim s As Double = Sin(fyaw * D2R)
    PositionEntity e, fx + lx * c + lz * s, ly, fz - lx * s + lz * c
End Sub

' Block makes a box in the frame: centre lx, ly, lz, size sx, sy, sz, tilted by pitch, painted c
' with metalness and roughness. A solid block gets a static body.
Sub Block(lx As Double, ly As Double, lz As Double, sx As Double, sy As Double, sz As Double, pitch As Double, c As Integer, metal As Double, rough As Double, solid As Boolean)
    Dim e As Integer
    If unitCube = 0 Then
        unitCube = CreateCube()
        e = unitCube
    Else
        e = CopyEntity(unitCube)
    End If
    ScaleEntity e, sx, sy, sz
    PutLocal e, lx, ly, lz
    RotateEntity e, pitch, fyaw, 0
    EntityColor e, c
    EntityPBR e, metal, rough
    If solid Then
        AddBody e, "static", "box"
        bodyCount += 1
    End If
End Sub

' Leg stands a visual walnut leg of height h at lx, lz in the frame; Brace is a thin cross brace.
Sub Leg(lx As Double, lz As Double, h As Double)
    Block lx, h / 2, lz, 0.07, h, 0.07, 0, walnut, 0, 0.55, False
End Sub

Sub Brace(lx As Double, ly As Double, lz As Double, sx As Double, sz As Double)
    Block lx, ly, lz, sx, 0.04, sz, 0, walnut, 0, 0.55, False
End Sub

' BuildRampA: in the frame of the first domino, a maple ramp with brass rails on three trestles falls
' 25 degrees towards it and ends 0.32 m up, so the ball strikes the domino above its middle. The
' lamp on the slim post glows red until the release.
Sub BuildRampA()
    Dim i As Integer
    fx = -9
    fz = 3.6
    fyaw = 0
    Block 0, 0.8, 1.25, 0.5, 0.06, 2.4, -25, maple, 0, 0.3, True
    Block 0.15, 0.855, 1.225, 0.04, 0.06, 2.4, -25, brass, 0.85, 0.35, True
    Block -0.15, 0.855, 1.225, 0.04, 0.06, 2.4, -25, brass, 0.85, 0.35, True
    For i = 0 To 2
        Leg -0.18, 0.55 + 0.7 * i, 0.44 + 0.325 * i
        Leg 0.18, 0.55 + 0.7 * i, 0.44 + 0.325 * i
    Next
    Block 0, 0.65, 2.55, 0.16, 1.3, 0.16, 0, walnut, 0, 0.55, True
    Block 0, 1.33, 2.55, 0.36, 0.05, 0.36, 0, brass, 0.85, 0.35, False
    lamp = CreateSphere(16)
    ScaleEntity lamp, 0.1, 0.1, 0.1
    PutLocal lamp, 0, 1.47, 2.55
    EntityColor lamp, RGB(60, 12, 10)
    EntityEmissive lamp, RGB(255, 50, 30), 10
End Sub

' BuildGong hangs a brass disc 0.36 m past the last spiral domino, facing it, in a walnut frame: a
' hammered face texture, a brass rim and a boss on each side (visual parts, one static body).
Sub BuildGong()
    Dim i As Integer = mainDom(mainCount - 1)
    Dim rim, boss As Integer
    Dim bx As Double = Sin(domYaw(i) * D2R) * 0.03
    Dim bz As Double = Cos(domYaw(i) * D2R) * 0.03
    fyaw = domYaw(i)
    fx = domX(i) - Sin(fyaw * D2R) * 0.36
    fz = domZ(i) - Cos(fyaw * D2R) * 0.36
    gongX = fx
    gongZ = fz
    Block 0.46, 0.46, 0, 0.04, 0.92, 0.04, 0, walnut, 0, 0.5, True
    Block -0.46, 0.46, 0, 0.04, 0.92, 0.04, 0, walnut, 0, 0.5, True
    Block 0, 0.9, 0, 0.96, 0.04, 0.04, 0, walnut, 0, 0.5, False
    gong = CreateCylinder(40)
    ScaleEntity gong, 0.8, 0.05, 0.8
    PositionEntity gong, fx, 0.47, fz
    RotateEntity gong, 90, fyaw, 0
    EntityColor gong, RGB(255, 255, 255)
    EntityTexture gong, CreateTexture(gongTile)
    EntityPBR gong, 0.85, 0.3
    AddBody gong, "static", "cylinder"
    bodyCount += 1
    rim = CreateTorus(0.1, 48)
    ScaleEntity rim, 0.8, 0.8, 0.8
    PositionEntity rim, fx, 0.47, fz
    RotateEntity rim, 0, fyaw, 0
    EntityColor rim, brass
    EntityPBR rim, 0.85, 0.35
    boss = CreateSphere(16)
    ScaleEntity boss, 0.14, 0.14, 0.14
    EntityColor boss, brass
    EntityPBR boss, 0.85, 0.35
    PositionEntity boss, fx + bx, 0.47, fz + bz
    boss = CopyEntity(boss)
    PositionEntity boss, fx - bx, 0.47, fz - bz
End Sub

' BuildTower: the marble tower 14.5 m out at 100 degrees: four legs with cross braces carry a walled
' tray, and ramp B falls 20 degrees towards the spiral on two trestles. The lantern on the back wall
' lights up at the finale.
Sub BuildTower()
    Dim i As Integer
    Dim y As Double
    fx = 14.5 * Cos(100 * D2R)
    fz = 14.5 * Sin(100 * D2R)
    towerX = fx
    towerZ = fz
    fyaw = towerYaw
    Block 0, 1.75, 0, 1.7, 0.1, 1.5, 0, walnut, 0, 0.55, True
    For i = 0 To 3
        Leg 0.75 - 1.5 * (i Mod 2), 0.65 - 1.3 * (i \ 2), 1.7
    Next
    For i = 0 To 1
        y = 0.55 + 0.6 * i
        Brace 0, y, 0.65, 1.5, 0.05
        Brace 0, y, -0.65, 1.5, 0.05
        Brace 0.75, y, 0, 0.05, 1.3
        Brace -0.75, y, 0, 0.05, 1.3
    Next
    Leg 0.6, -2.2, 1.19
    Leg -0.6, -2.2, 1.19
    Leg 0.6, -4, 0.53
    Leg -0.6, -4, 0.53
    Block 0, 1.925, 0.71, 1.7, 0.25, 0.08, 0, maple, 0, 0.3, True
    Block 0.81, 1.925, 0, 0.08, 0.25, 1.5, 0, maple, 0, 0.3, True
    Block -0.81, 1.925, 0, 0.08, 0.25, 1.5, 0, maple, 0, 0.3, True
    Block 0, 0.804, -3.367, 1.5, 0.08, 5.6, -20, maple, 0, 0.3, True
    Block 0.79, 0.898, -3.401, 0.06, 0.12, 5.6, -20, brass, 0.85, 0.35, True
    Block -0.79, 0.898, -3.401, 0.06, 0.12, 5.6, -20, brass, 0.85, 0.35, True
    lantern = CreateSphere(24)
    ScaleEntity lantern, 0.24, 0.24, 0.24
    PutLocal lantern, 0, 2.2, 0.71
    EntityColor lantern, RGB(90, 70, 40)
    EntityEmissive lantern, RGB(255, 196, 120), 1.2
End Sub

' Marble returns a new glass marble of jewel j (0-7) or, for 8, the steel starter ball. The first
' of each kind is its master; the rest are copies that share its paint and its sphere.
Function Marble(j As Integer) As Integer
    Dim e As Integer
    If mmaster(j) <> 0 Then Return CopyEntity(mmaster(j))
    e = CreateSphere(32)
    If j = 8 Then
        ScaleEntity e, 0.2, 0.2, 0.2
        EntityColor e, RGB(214, 216, 222)
        EntityPBR e, 1, 0.1
    Else
        ScaleEntity e, 0.16, 0.16, 0.16
        EntityColor e, jewels(j)
        EntityPBR e, 0, 0.05
    End If
    mmaster(j) = e
    Return e
End Function

' BuildMarbles: the steel ball waits on ramp A (its body comes at the release), 48 marbles sit in
' the tray in six rows (front row first), and 16 hidden marbles wait for clicks. Their handles form
' one block, marbleFirst .. marbleLast.
Sub BuildMarbles()
    Dim i As Integer
    For i = 0 To 8
        mmaster(i) = 0
    Next
    For i = 0 To 80
        hasBody(i) = False
    Next
    starter = Marble(8)
    marbleFirst = starter
    PositionEntity starter, -9, 1.32, 5.657
    For i = 0 To TRAY - 1
        trayM(i) = Marble(NextRandom(8))
        PutLocal trayM(i), 0.19 * (i Mod 8) - 0.665, 1.884, 0.2 * (i \ 8) - 0.6
        AddBody trayM(i), "dynamic", "sphere", 1
        BodyMaterial trayM(i), 0.5, 0.3
        BodyDamping trayM(i), 0.35, 0.4
        hasBody(trayM(i) - marbleFirst) = True
        bodyCount += 1
    Next
    For i = 0 To POOL - 1
        poolM(i) = Marble(NextRandom(8))
        PositionEntity poolM(i), 0, -30, 0
        HideEntity poolM(i)
    Next
    marbleLast = poolM(POOL - 1)
End Sub

' BuildScene clears the world and builds all of it; R runs it again. Light (CR-C7): WorldSun at 17
' degrees, a key turned like the sun (-el, 180 - az), luminance 2.42; bloom threshold 1.5.
Public Sub BuildScene()
    Dim tex As Integer
    ClearWorld
    bodyCount = 0
    unitCube = 0
    WorldSun SUNEL, SUNAZ, 3
    WorldEnvironment 1
    WorldExposure EXPOSURE
    WorldShadows True
    WorldBloom 0.45, 0.4, 1.5
    WorldFog RGB(150, 140, 135), 40, 160
    cam = CreateCamera(42)
    CameraRange cam, 0.05, 400
    SoundListener cam
    keyLight = CreateLight("directional", RGB(255, 212, 168), 3.4)
    RotateEntity keyLight, -SUNEL, 180 - SUNAZ, 0
    LightShadow keyLight, True, SHADOWMAP, 17
    floorE = CreatePlane()
    ScaleEntity floorE, 400, 1, 400
    tex = CreateTexture(tile)
    TextureRepeat tex, 100, 100
    EntityTexture floorE, tex
    EntityPBR floorE, 0.2, 0.25
    EntityShadow floorE, False, True
    AddBody floorE, "static", "box"
    BodyMaterial floorE, 0.6, 0.15
    bodyCount += 1
    BuildRampA
    BuildCourse
    BuildGong
    BuildTower
    BuildMarbles
    dust = CreateEmitter(3000)
    EmitterRate dust, 0, 1.4
    EmitterMotion dust, 0.55, 80, 0, 0.2, 0
    EmitterLook dust, RGB(120, 104, 84), RGB(40, 34, 28), 0.2, 0.7
    sparks = CreateEmitter(4000)
    PositionEntity sparks, gongX, 0.95, gongZ
    EmitterRate sparks, 0, 1.6
    EmitterMotion sparks, 7, 25, 0, -9.8, 0
    EmitterLook sparks, RGB(255, 200, 90), RGB(200, 60, 10), 0.06, 0.015
End Sub
