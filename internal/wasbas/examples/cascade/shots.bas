' shots.bas - the camera: a 20 s opening of four shots (a crane beside ramp A with the sun across the
' frame, a dolly beside the wave front, a low close-up ahead of it, a reveal that ends 18 m out at 55
' degrees), then a drag orbit that drifts on its own after three quiet seconds, and a finale shot that
' glides in to the gong when it rings
Import layout
Import scene
Import impacts

Public Const OPENING = 20
Const ORBYAW = -30
Const REVPITCH = 55
Const REVDIST = 18
Const ORBPITCH = 28
Const ORBDIST = 14
Const FINALELEN = 9
Const SUNKEEP = 60
Public Dim orbit As Boolean
Public Dim shot As Integer = -1
Dim ex, ey, ez, tx, ty, tz, fov, fs, tilt, idle As Double
Dim cx, cy, cz, oy, op, od, oyT, opT, odT As Double
Dim fex, fey, fez, ftx, fty, ftz As Double
Dim finMode As Integer
Dim driftDir As Integer = 1

' Ease is smoothstep on u clamped to 0..1.
Function Ease(u As Double) As Double
    Dim v As Double = Max(0.0, Min(1.0, u))
    Return v * v * (3 - 2 * v)
End Function

' Jitter is the camera shake after the gong, from the demo's LCG.
Function Jitter() As Double
    If shake <= 0 Then Return 0.0
    Return (NextRandom(21) - 10) * 0.006 * shake
End Function

' PathPoint is the build position at fractional step u of the main path, clamped to the path.
Function PathPoint(u As Double) As Vec3
    Dim v As Double = Max(0.0, Min(mainCount - 1.001, u))
    Dim i As Integer = CInt(Int(v))
    Dim a As Integer = mainDom(i)
    Dim b As Integer = mainDom(i + 1)
    Return Vec3(domX(a) + (domX(b) - domX(a)) * (v - i), 0, domZ(a) + (domZ(b) - domZ(a)) * (v - i))
End Function

' ResetShots restarts the opening's wave front and forces a cut.
Public Sub ResetShots()
    fs = 0
    shot = -1
End Sub

' Wrap180 turns an angle in degrees into -180 .. 180.
Function Wrap180(a As Double) As Double
    Return a - 360 * Int((a + 180) / 360)
End Function

' StartOrbit hands the camera to the orbit. After the opening it starts at the pose the reveal ends in
' (18 m, 55 degrees) and drifts down to the 14 m, 28 degree view at once; after a skip it starts in
' that view and waits for three quiet seconds. The yaw puts the sun across the frame.
Public Sub StartOrbit(drift As Boolean)
    orbit = True
    oy = ORBYAW
    op = ORBPITCH
    od = ORBDIST
    If drift Then
        op = REVPITCH
        od = REVDIST
    End If
    oyT = oy
    opT = op
    odT = od
    idle = 0
    driftDir = 1
    If drift Then idle = 3
End Sub

' OrbitInput turns the orbit by a drag of dx, dy pixels and zooms by wheel steps.
Public Sub OrbitInput(dx As Integer, dy As Integer, wheel As Integer)
    oyT -= dx * 0.3
    opT = Max(6.0, Min(86.0, opT + dy * 0.25))
    odT = Max(4.0, Min(45.0, odT + wheel * 1.6))
    idle = 0
    If finMode = 1 Then finMode = 2
End Sub

' FinalePose frames the gong from 5.5 m, 1.2 m up and a little to the side, looking on towards tower B
' and ramp B behind it.
Sub FinalePose()
    Dim dx As Double = towerX - gongX
    Dim dz As Double = towerZ - gongZ
    Dim n As Double = Sqr(dx * dx + dz * dz)
    dx /= n
    dz /= n
    fex = gongX - dx * 5.5 - dz * 1.4
    fey = 1.2
    fez = gongZ - dz * 5.5 + dx * 1.4
    ftx = gongX + dx * 2.5
    fty = 1.1
    ftz = gongZ + dz * 2.5
End Sub

' FinaleWeight is 0 to 1: the finale shot glides in over 1.5 s after the gong rings, holds, and glides
' back. It is skipped when the user dragged in the 3 quiet seconds before the gong, or drags during it.
Function FinaleWeight(st As Double) As Double
    Dim t As Double
    If finaleAt < 0 Then
        finMode = 0
        Return 0.0
    End If
    If finMode = 0 Then
        finMode = 2
        If idle >= 3 Then finMode = 1
    End If
    If finMode <> 1 Then Return 0.0
    t = st - finaleAt
    If t > FINALELEN Then Return 0.0
    Return Ease(t / 1.5) * Ease((FINALELEN - t) / 1.5)
End Function

' OrbitCamera turns around the course centre; when idle it drifts 5 degrees a second, towards the
' 28 degree view from 14 m, and turns round before the view comes within 60 degrees of the sun (the
' view-sun angle is Wrap180(yaw + SUNAZ)). The finale shot blends in over it.
Sub OrbitCamera(st As Double, dt As Double)
    Dim k As Double = Min(1.0, dt * 6)
    Dim c, w, f, s As Double
    idle += dt
    If idle > 3 Then
        s = Wrap180(oyT + SUNAZ)
        If Abs(s) < SUNKEEP Then
            If s < 0 Then driftDir = -1 Else driftDir = 1
        ElseIf Abs(Wrap180(oyT + driftDir * 5 * dt + SUNAZ)) < SUNKEEP Then
            driftDir = -driftDir
        End If
        oyT += driftDir * 5 * dt
        opT += (ORBPITCH - opT) * Min(1.0, dt * 0.5)
        odT += (ORBDIST - odT) * Min(1.0, dt * 0.5)
    End If
    oy += (oyT - oy) * k
    op += (opT - op) * k
    od += (odT - od) * k
    c = Cos(op * D2R) * od
    ex = Sin(oy * D2R) * c
    ey = 0.4 + Sin(op * D2R) * od
    ez = Cos(oy * D2R) * c
    tx = 0
    ty = 0.4
    tz = 0
    f = 52
    w = FinaleWeight(st)
    If w > 0 Then
        FinalePose
        ex += (fex - ex) * w
        ey += (fey - ey) * w
        ez += (fez - ez) * w
        tx += (ftx - tx) * w
        ty += (fty - ty) * w
        tz += (ftz - tz) * w
        f = 52 + (46 - 52) * w
    End If
    PositionEntity cam, ex + Jitter(), ey + Jitter(), ez
    LookAt cam, tx, ty, tz
    CameraFOV cam, f
End Sub

' UpdateCamera places the camera for show time st. A change of shot is a cut (the reveal glides on
' from the close-up); within a shot the eye and the aim follow their marks, so the dolly and the
' close-up ride the wave front smoothly.
Public Sub UpdateCamera(st As Double, dt As Double)
    Dim s As Integer = 3
    Dim u, k, c As Double
    Dim p, f, eye, aim As Vec3
    fs += (front - fs) * Min(1.0, dt * 2.5)
    If orbit Then
        OrbitCamera st, dt
        Exit Sub
    End If
    If st < 15 Then s = 2
    If st < 11 Then s = 1
    If st < 4.5 Then s = 0
    tilt = 0
    Select Case s
        Case 0
            u = Ease(st / 4.5)
            eye = Vec3(-7 + 0.4 * u, 0.5 + 1.7 * u, 1.2 - 0.2 * u)
            aim = Vec3(-9, 1 - 0.5 * u, 3.6 - 1 * u)
            fov = 42
        Case 1
            p = PathPoint(fs)
            f = (PathPoint(fs + 3) - p).Normalized()
            eye = Vec3(p.X + f.Z * 2.4 - f.X * 1.2, 1.1, p.Z - f.X * 2.4 - f.Z * 1.2)
            aim = p + f * 1.0 + Vec3(0, 0.25, 0)
            fov = 50
        Case 2
            p = PathPoint(fs + 11)
            f = (PathPoint(fs + 14) - p).Normalized()
            eye = Vec3(p.X - f.Z * 0.42, 0.2, p.Z + f.X * 0.42)
            aim = PathPoint(fs) + Vec3(0, 0.3, 0)
            cx = eye.X
            cy = eye.Y
            cz = eye.Z
            fov = 30
            tilt = 3
        Case 3
            u = Ease((st - 15) / 5)
            c = Cos(REVPITCH * D2R) * REVDIST
            eye = Vec3(cx + (Sin(ORBYAW * D2R) * c - cx) * u, cy + (0.4 + Sin(REVPITCH * D2R) * REVDIST - cy) * u, cz + (Cos(ORBYAW * D2R) * c - cz) * u)
            aim = (PathPoint(fs) + Vec3(0, 0.3, 0)) * (1 - u) + Vec3(0, 0.4, 0) * u
            fov = 30 + 22 * u
            tilt = 3 * (1 - u)
    End Select
    k = Min(1.0, dt * 5)
    If s <> shot AndAlso s <> 3 Then k = 1
    shot = s
    ex += (eye.X - ex) * k
    ey += (eye.Y - ey) * k
    ez += (eye.Z - ez) * k
    tx += (aim.X - tx) * k
    ty += (aim.Y - ty) * k
    tz += (aim.Z - tz) * k
    PositionEntity cam, ex + Jitter(), ey + Jitter(), ez
    LookAt cam, tx, ty, tz
    If tilt <> 0 Then TurnEntity cam, 0, 0, tilt
    CameraFOV cam, fov
End Sub
