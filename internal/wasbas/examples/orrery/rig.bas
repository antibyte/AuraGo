' rig.bas - the camera: a 16 s opening (a low dolly-in while the lamp flickers on and the sun wakes,
' a slow-motion ride beside the Earth, a crane up to the orbit), then an orbit with inertia, wheel
' zoom, limits and an idle auto-turn. A picked part becomes the centre of the orbit.
Import room
Import orrery

Public Const OPENING = 16
Const D2R = 0.0174532925199433
Const HOMEYAW = 35
Const HOMEPITCH = 28
Const HOMEDIST = 1.9
Public Dim cam As Integer
Public Dim orbit As Boolean
Public Dim focus As Integer = -1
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
    yaw = HOMEYAW
    pit = HOMEPITCH
    dist = HOMEDIST
    distT = HOMEDIST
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
    If i >= 0 Then distT = focusDist(i) Else distT = HOMEDIST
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

' Interpolate the aim and the camera's offset from it separately. The offset always points
' into the same quadrant, even if the Earth and the orbit start on opposite sides of the Sun.
' This keeps the view direction defined and the camera above the moving arms on both passes.
Public Sub UpdateCamera(st As Double, dt As Double)
    Dim u, ride, lift, arc, radius, fov As Double
    Dim aim, offset, home As Vec3
    If orbit Then
        OrbitCamera dt
        Exit Sub
    End If
    u = Ease(st / 5.5)
    aim = Vec3(0, 0.35 + 0.04 * u, 0)
    offset = Vec3(0.52 + 0.18 * u, -0.13 + 0.39 * u, 1.97 - 0.69 * u)
    fov = 36
    If st > 4.8 Then
        ride = Ease((st - 4.8) / 2.4)
        arc = Ease((st - 6) / 6)
        aim = aim * (1 - ride) + PlanetPos(3) * ride
        offset = offset * (1 - ride) + Vec3(0.24 - 0.15 * arc, 0.13, 0.06 + 0.15 * arc) * ride
        fov += 6 * ride
    End If
    If st > 12 Then
        lift = Ease((st - 12) / (OPENING - 12))
        radius = Cos(HOMEPITCH * D2R) * HOMEDIST
        home = Vec3(Sin(HOMEYAW * D2R) * radius, Sin(HOMEPITCH * D2R) * HOMEDIST, Cos(HOMEYAW * D2R) * radius)
        aim = aim * (1 - lift) + Vec3(0, 0.3, 0) * lift
        offset = offset * (1 - lift) + home * lift
    End If
    PositionEntity cam, aim.X + offset.X, aim.Y + offset.Y, aim.Z + offset.Z
    LookAt cam, aim.X, aim.Y, aim.Z
    CameraFOV cam, fov
End Sub
