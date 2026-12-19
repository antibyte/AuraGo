' bridge.bas - the 3D view of the bridge: a deep star field and four landmarks that sweep by while the ship turns, 72
' glowing streaks that stretch with the warp factor, a shield bubble that brightens with its percent, and a ship built
' from primitives that flies in when a channel is opened. The ship itself is only a camera: the bridge looks along its
' heading, so a new course turns the whole view. Everything eases towards its target; the orders only set the targets.
' The viewscreen is the upper 372 rows of the 960 x 540 picture (the console covers the rest), so the camera looks 10
' degrees down: the vanishing point of the streaks then sits in the middle of the viewscreen at row 186.
Import Words
Import Ships
Public Const NSTAR = 120
Public Const VPX = 480
Public Const VPY = 186
Public Dim hdg As Double, hdgT As Double, turnRate As Double
Public Dim wp As Double, wpT As Double
Public Dim sh As Double, shT As Double
Public Dim flashSh As Double, flashWp As Double
Public Dim hailShip As Integer, hailT As Double
Public Dim brX As Double, brY As Double, brR As Double, brD As Double, brOn As Boolean
Public Dim clock As Double
Dim body As Integer, cam As Integer, rig As Integer, dome As Integer, shipG As Integer
Dim stE(NSTAR - 1) As Integer, stX(NSTAR - 1) As Double, stY(NSTAR - 1) As Double, stZ(NSTAR - 1) As Double
Dim seed As Integer = 4242
Dim streaksOn As Boolean, domeOn As Boolean
Dim camPitch As Double, camRoll As Double, camFov As Double
Const D2R = 0.0174533

Function Rand01() As Double
    seed = (seed * 75 + 74) Mod 65537
    Return seed / 65537
End Function

Public Function EaseOut(x As Double) As Double
    Dim q As Double = 1 - Min(Max(x, 0), 1)
    Return 1 - q * q * q
End Function

Public Function EaseIn(x As Double) As Double
    Dim q As Double = Min(Max(x, 0), 1)
    Return q * q * q
End Function

' AngDiff is the shortest turn from a to b in degrees, -180 to 180.
Public Function AngDiff(b As Double, a As Double) As Double
    Dim d As Double = b - a
    Do While d > 180
        d = d - 360
    Loop
    Do While d < -180
        d = d + 360
    Loop
    Return d
End Function

' Orb puts a lit ball at a bearing (degrees clockwise from north), an elevation and a distance; col is its paint, glow its own light.
Function Orb(bearing As Double, el As Double, dist As Double, r As Double, col As Integer, glow As Integer, gi As Double, a As Double) As Integer
    Dim e As Integer = CreateSphere(32), b As Double = bearing * D2R, v As Double = el * D2R
    PositionEntity e, dist * Cos(v) * Sin(b), dist * Sin(v), -dist * Cos(v) * Cos(b)
    ScaleEntity e, r * 2, r * 2, r * 2
    EntityColor e, col
    If glow <> 0 Then EntityEmissive e, glow, gi
    If a < 1 Then EntityAlpha e, a
    Return e
End Function

' Gate puts a glowing ring at a bearing, facing the middle: the four compass gates.
Dim gates(3) As Integer, nGate As Integer
Sub Gate(bearing As Double, col As Integer, size As Double)
    Dim e As Integer = CreateTorus(0.022, 48), b As Double = bearing * D2R
    gates(nGate) = e: nGate = nGate + 1
    PositionEntity e, 95 * Sin(b), 2, -95 * Cos(b)
    ScaleEntity e, size, size, size
    RotateEntity e, 90, 180 - bearing, 0
    EntityColor e, 0
    EntityEmissive e, col, 0.8
End Sub

' ShowGates hides the four compass gates while a ship is in view, so nothing sits on top of it.
Sub ShowGates(on1 As Boolean)
    Dim i As Integer
    For i = 0 To 3
        If on1 Then ShowEntity gates(i) Else HideEntity gates(i)
    Next
End Sub

' BuildWorld makes everything once: camera, lights, landmarks, stars, streaks and the shield.
Public Sub BuildWorld()
    Dim i As Integer, e As Integer, st As Integer, a As Double, r As Double, c As Integer
    body = CreatePivot()
    cam = CreateCamera(60)
    EntityParent cam, body, False
    CameraRange cam, 0.1, 1200
    rig = CreatePivot()
    EntityParent rig, body, False
    WorldClearColor RGB(3, 5, 12)
    WorldBloom 0.35, 0.5, 1
    e = CreateLight("directional", RGB(255, 238, 220), 2.6)
    EntityParent e, rig, False
    RotateEntity e, -28, -38, 0
    e = CreateLight("directional", RGB(110, 170, 255), 1.5)
    EntityParent e, rig, False
    RotateEntity e, -8, 160, 0
    e = CreateLight("ambient", RGB(120, 140, 210), 1.3)
    ' landmarks: a ringed gas giant, an ice moon, a sun with a halo and a nebula, each at its own bearing
    e = Orb(35, 9, 170, 30, RGB(222, 150, 96), RGB(70, 34, 14), 1, 1)
    e = CreateTorus(0.05, 64)
    PositionEntity e, 170 * Cos(9 * D2R) * Sin(35 * D2R), 170 * Sin(9 * D2R), -170 * Cos(9 * D2R) * Cos(35 * D2R)
    ScaleEntity e, 120, 120, 120
    RotateEntity e, 16, 0, 20
    EntityColor e, RGB(235, 205, 160)
    EntityEmissive e, RGB(90, 64, 36), 1
    EntityAlpha e, 0.85
    e = Orb(64, -3, 85, 6, RGB(170, 205, 235), RGB(40, 70, 100), 1, 1)
    e = Orb(305, 12, 260, 15, 0, RGB(255, 236, 190), 3, 1)
    e = Orb(305, 12, 262, 38, 0, RGB(255, 150, 70), 1.2, 0.16)
    e = Orb(190, 8, 300, 80, 0, RGB(210, 60, 170), 1.1, 0.12)
    e = Orb(200, 14, 290, 62, 0, RGB(70, 90, 240), 1.3, 0.14)
    e = Orb(178, 2, 280, 48, 0, RGB(40, 200, 200), 1, 0.12)
    Gate 0, RGB(255, 190, 80), 16
    Gate 90, RGB(80, 220, 255), 11
    Gate 180, RGB(80, 220, 255), 11
    Gate 270, RGB(80, 220, 255), 11
    For st = 0 To 1
        e = CreatePoints(1.8 + st * 1.2)
        For i = 1 To 380 - st * 220
            a = Rand01() * 6.283185
            r = Rand01() * 2 - 1
            c = RGB(200 + CInt(Rand01() * 55), 200 + CInt(Rand01() * 55), 235 + CInt(Rand01() * 20))
            If Rand01() < 0.18 Then c = RGB(255, 205 + CInt(Rand01() * 40), 150)
            AddPoint e, 400 * Sqr(1 - r * r) * Sin(a), 400 * r, -400 * Sqr(1 - r * r) * Cos(a), c
        Next
    Next
    For i = 0 To NSTAR - 1
        e = CreateCube()
        EntityParent e, rig, False
        EntityColor e, 0
        c = RGB(190, 225, 255)
        If i Mod 3 = 1 Then c = RGB(255, 245, 225)
        If i Mod 3 = 2 Then c = RGB(150, 190, 255)
        EntityEmissive e, c, 1.8
        stE(i) = e
        Respawn i, -2 - Rand01() * 148
    Next
    dome = CreateSphere(24)
    SetupDome dome
    HideEntity dome
End Sub

Sub SetupDome(e As Integer)
    EntityParent e, rig, False
    ScaleEntity e, -5.5, 5.5, 5.5
    EntityColor e, 0
    EntityEmissive e, RGB(80, 200, 255), 1
    EntityAlpha e, 0.05
End Sub

' Respawn puts streak i at a new place on a ring around the line of flight, z metres in front of the ship.
Sub Respawn(i As Integer, z As Double)
    Dim a As Double = Rand01() * 6.283185, r As Double = 3 + 30 * Rand01() * Rand01()
    stX(i) = r * Cos(a)
    stY(i) = r * Sin(a) * 0.8
    stZ(i) = z
End Sub

' StartHail starts the visit of ship n: it flies in from far away, holds, and leaves again.
Public Sub StartHail(n As Integer)
    If shipG <> 0 Then FreeEntity shipG
    shipG = BuildShip(n)
    If shipG = 0 Then Exit Sub
    EntityParent shipG, rig, False
    ScaleEntity shipG, 2, 2, 2
    PositionEntity shipG, -46, 16, -140
    hailShip = n
    hailT = 0
End Sub

Public Sub SetCourse(n As Double)
    hdgT = n
End Sub

Public Sub SetWarp(n As Double)
    wpT = n
    flashWp = 1
End Sub

Public Sub SetShields(n As Double)
    shT = n
    flashSh = 1
End Sub

' MoveShip flies the visiting ship along its three acts and keeps its screen place for the target brackets.
Sub MoveShip(dt As Double)
    Dim t As Double = hailT, x As Double, y As Double, z As Double, yaw As Double, p As Double
    Dim tin As Double = 1.7, tout As Double = 9, tleave As Double = 2.1, q As Double
    If hailShip = 0 Then Exit Sub
    ShowGates False
    hailT = hailT + dt
    t = hailT
    If t < tin Then
        q = EaseOut(t / tin)
        x = 46 - 41 * q: y = 16 - 15 * q: z = -140 + 118 * q
        yaw = 156 + 70 * q: p = -8 * (1 - q)
    ElseIf t < tout Then
        q = t - tin
        x = 5 + 0.5 * Sin(q * 0.9): y = 1 + 0.35 * Sin(q * 1.3): z = -22 + 0.8 * Sin(q * 0.6)
        yaw = -134 + 8 * Sin(q * 0.5): p = 3 * Sin(q * 0.8)
    ElseIf t < tout + tleave Then
        q = EaseIn((t - tout) / tleave)
        x = 5 + 40 * q: y = 1 + 16 * q: z = -22 - 178 * q
        yaw = -134 - 70 * q: p = 12 * q
    Else
        FreeEntity shipG
        shipG = 0: hailShip = 0: brOn = False
        ShowGates True
        Exit Sub
    End If
    PositionEntity shipG, x, y, z
    RotateEntity shipG, p, yaw, 7 * Sin(t * 1.3)
    ' the screen place of the ship: the camera is pitched down and rolled a little, so turn the point the same way back
    Dim cy As Double = y * Cos(camPitch * D2R) + z * Sin(camPitch * D2R)
    Dim cz As Double = -y * Sin(camPitch * D2R) + z * Cos(camPitch * D2R)
    Dim cx As Double = x * Cos(camRoll * D2R) + cy * Sin(camRoll * D2R)
    Dim fy As Double = 270 / Tan(camFov * D2R / 2)
    cy = -x * Sin(camRoll * D2R) + cy * Cos(camRoll * D2R)
    brOn = cz < -1
    If brOn Then
        brX = 480 + cx / (-cz) * fy
        brY = 270 - cy / (-cz) * fy
        brR = fy * 6.4 / (-cz)
        brD = -cz
    End If
End Sub

' StepWorld moves everything by dt seconds and draws the 3D picture. The 2D drawing comes after it.
Public Sub StepWorld(dt As Double)
    Dim i As Integer, d As Double, rate As Double, spd As Double, ln As Double, th As Double, a As Double, w As Double
    Dim cr As Integer
    clock = clock + dt
    d = AngDiff(hdgT, hdg)
    rate = Min(Max(d * 1.6, -55), 55)
    turnRate = turnRate + (rate - turnRate) * (1 - Exp(-dt * 5))
    hdg = hdg + turnRate * dt
    Do While hdg < 0
        hdg = hdg + 360
    Loop
    Do While hdg >= 360
        hdg = hdg - 360
    Loop
    wp = wp + (wpT - wp) * (1 - Exp(-dt * 1.5))
    sh = sh + (shT - sh) * (1 - Exp(-dt * 3))
    flashSh = Max(flashSh - dt * 1.4, 0)
    flashWp = Max(flashWp - dt * 1.8, 0)
    ' the camera: pitched down, a gentle sway, a bank in the turns and a tremble at high warp
    camPitch = -10 + 0.35 * Sin(clock * 0.7) + wp * 0.03 * Sin(clock * 41)
    camRoll = 0.5 * Sin(clock * 0.45) + Min(Max(turnRate * 0.07, -4), 4) + wp * 0.03 * Sin(clock * 37)
    camFov = 60 + wp * 1.7 + flashWp * 3
    RotateEntity body, 0, -hdg, 0
    RotateEntity cam, camPitch, 0, camRoll
    CameraFOV cam, camFov
    ' streaks: dots at warp 1, long lines at warp 9; hidden at a stop
    If wp < 0.04 Then
        If streaksOn Then
            For i = 0 To NSTAR - 1
                HideEntity stE(i)
            Next
            streaksOn = False
        End If
    Else
        If Not streaksOn Then
            For i = 0 To NSTAR - 1
                ShowEntity stE(i)
            Next
            streaksOn = True
        End If
        spd = 10 + wp * wp * 4.5
        ln = 0.3 + wp * wp * 0.45
        th = 0.012 + wp * 0.0025
        For i = 0 To NSTAR - 1
            stZ(i) = stZ(i) + spd * dt
            If stZ(i) > -2 Then Respawn i, -150 - Rand01() * 30
            PositionEntity stE(i), stX(i), stY(i), stZ(i) - ln / 2
            ScaleEntity stE(i), th, th, ln
        Next
    End If
    ' the shield bubble: a clear sphere seen from inside (the hex net on top of it is drawn in 2D); amber when the shield is low
    If sh < 0.5 Then
        If domeOn Then HideEntity dome: domeOn = False
    Else
        If Not domeOn Then ShowEntity dome: domeOn = True
        a = sh / 100
        w = 0.5 + 0.5 * Sin(clock * 2.6)
        cr = RGB(80 + CInt(175 * (1 - Min(a * 1.6, 1))), 200 - CInt(50 * (1 - Min(a * 1.6, 1))), 255 - CInt(195 * (1 - Min(a * 1.6, 1))))
        EntityEmissive dome, cr, 0.9 + 0.5 * a
        EntityAlpha dome, Min(0.025 + 0.085 * a + 0.03 * w * a + 0.16 * flashSh, 0.5)
        TurnEntity dome, 0, 4 * dt, 0
    End If
    MoveShip dt
    RenderWorld
End Sub
