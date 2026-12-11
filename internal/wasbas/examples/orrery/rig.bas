' rig.bas - the camera: a 16 s opening (a low dolly-in while the lamp flickers on and the sun wakes,
' a slow-motion ride beside the Earth, a crane up to the orbit), then an orbit with inertia, wheel
' zoom, limits and an idle auto-turn. A picked part becomes the centre of the orbit.
Import room
Import orrery

Public Const OPENING = 16
Const D2R = 0.0174532925199433
Const SINY = 0.573576436351046
Const COSY = 0.819152044288992
Const ORBR = 1.6776
Public Dim cam As Integer
Public Dim orbit As Boolean
Public Dim focus As Integer = -1
Dim shot As Integer = -1
Dim ex, ey, ez, tx, ty, tz, rx, ry, rz, qx, qy, qz As Double
Dim yaw, pit, dist, distT, vy, vp, idle, blend As Double
Dim cx, cy, cz, bx, by, bz As Double
Dim focusDist() As Double = {0.62, 0.22, 0.26, 0.3, 0.2, 0.26, 0.45, 0.5}

' MakeCamera makes the camera; the positional sounds are heard from it.
Public Sub MakeCamera()
    cam = CreateCamera(34)
    CameraRange cam, 0.02, 40
    SoundListener cam
End Sub

' Centre is where the orbit looks: the followed part, else the middle of the orrery.
Function Centre() As Vec3
    If focus >= 0 Then Return PlanetPos(focus)
    Return Vec3(0, 0.3, 0)
End Function

' StartOrbit takes over at the crane's end pose (yaw 35, pitch 28, 1.9 m out). With drift the idle
' auto-turn starts at once; after a skip it waits for four quiet seconds.
Public Sub StartOrbit(drift As Boolean)
    orbit = True
    yaw = 35
    pit = 28
    dist = 1.9
    distT = 1.9
    vy = 0
    vp = 0
    blend = 1
    idle = 0
    If drift Then idle = 4
End Sub

' SetFocus makes part i (or -1, the whole orrery) the centre: the centre glides there in one second
' and then follows it exactly, and the distance eases to a close view of it.
Public Sub SetFocus(i As Integer)
    focus = i
    bx = cx
    by = cy
    bz = cz
    blend = 0
    idle = 0
    If i >= 0 Then distT = focusDist(i) Else distT = 1.9
End Sub

' OrbitInput: while held, a drag of dx, dy pixels turns the view and sets the spin it leaves behind;
' each wheel step zooms by 12 % within 0.5-3.2 m (0.14 m when following a part).
Public Sub OrbitInput(dx As Integer, dy As Integer, wheel As Integer, held As Boolean, dt As Double)
    Dim lo As Double = 0.5
    If focus >= 0 Then lo = 0.14
    If held Then
        vy = -dx * 0.25 / Max(0.008, dt)
        vp = dy * 0.2 / Max(0.008, dt)
        idle = 0
    End If
    If wheel <> 0 Then
        distT = Max(lo, Min(3.2, distT * (1 + 0.12 * wheel)))
        idle = 0
    End If
End Sub

' OrbitCamera turns by the spin, which dies away within about a second; after four quiet seconds the
' view turns on its own at 6 degrees a second. The pitch stays within 6-65 degrees.
Sub OrbitCamera(dt As Double)
    Dim k As Double = Min(1.0, dt * 2.5)
    Dim p As Vec3 = Centre()
    Dim c, u As Double
    idle += dt
    yaw += vy * dt
    pit = Max(6.0, Min(65.0, pit + vp * dt))
    vp -= vp * k
    If idle > 4 Then
        vy += (6 - vy) * Min(1.0, dt * 0.8)
    Else
        vy -= vy * k
    End If
    blend = Min(1.0, blend + dt)
    u = Ease(blend)
    cx = bx + (p.X - bx) * u
    cy = by + (p.Y - by) * u
    cz = bz + (p.Z - bz) * u
    dist += (distT - dist) * Min(1.0, dt * 4)
    c = Cos(pit * D2R) * dist
    PositionEntity cam, cx + Sin(yaw * D2R) * c, cy + Sin(pit * D2R) * dist, cz + Cos(yaw * D2R) * c
    LookAt cam, cx, cy, cz
    CameraFOV cam, 42
End Sub

' UpdateCamera places the camera for show time st: the opening's three shots, then the orbit. A new
' shot is a cut (the crane glides on from the ride); within a shot the eye and the aim ease along.
Public Sub UpdateCamera(st As Double, dt As Double)
    Dim s As Integer = 2
    Dim u, k, fov, h0, hx, hz, h1 As Double
    Dim p, d, eye, aim As Vec3
    If orbit Then
        OrbitCamera dt
        Exit Sub
    End If
    If st < 12 Then s = 1
    If st < 5.5 Then s = 0
    Select Case s
        Case 0
            u = Ease(st / 5.5)
            eye = Vec3(1.55 - 0.6 * u, 0.2 + 0.1 * u, 1.25 - 0.5 * u)
            aim = Vec3(0, 0.36 + 0.06 * u, 0)
            fov = 34
        Case 1
            p = PlanetPos(3)
            d = Vec3(p.X, 0, p.Z)
            If d.Length() < 0.01 Then d = Vec3(1, 0, 0) Else d = d.Normalized()
            eye = Vec3(p.X - d.Z * 0.22 + d.X * 0.04, 0.58, p.Z + d.X * 0.22 + d.Z * 0.04)
            aim = Vec3(p.X, 0.43, p.Z)
            fov = 44
        Case 2
            u = Ease((st - 12) / 4)
            h0 = Sqr(rx * rx + rz * rz)
            hx = rx / h0 + (SINY - rx / h0) * u
            hz = rz / h0 + (COSY - rz / h0) * u
            h1 = Sqr(hx * hx + hz * hz)
            If h1 < 0.2 Then
                hx = SINY
                hz = COSY
                h1 = 1
            End If
            h1 = (h0 + (ORBR - h0) * u) / h1
            eye = Vec3(hx * h1, ry + (1.192 - ry) * u, hz * h1)
            k = Ease((u - 0.3) / 0.7)
            aim = Vec3(qx * (1 - k), qy + (0.3 - qy) * k, qz * (1 - k))
            fov = 44 - 2 * u
    End Select
    k = Min(1.0, dt * 4)
    If s <> shot AndAlso s <> 2 Then k = 1
    If s = 2 Then k = 1
    shot = s
    ex += (eye.X - ex) * k
    ey += (eye.Y - ey) * k
    ez += (eye.Z - ez) * k
    tx += (aim.X - tx) * k
    ty += (aim.Y - ty) * k
    tz += (aim.Z - tz) * k
    If s = 1 Then
        rx = ex
        ry = ey
        rz = ez
        qx = tx
        qy = ty
        qz = tz
    End If
    PositionEntity cam, ex, ey, ez
    LookAt cam, tx, ty, tz
    CameraFOV cam, fov
End Sub
