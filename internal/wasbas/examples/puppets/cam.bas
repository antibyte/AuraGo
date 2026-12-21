' cam.bas - the camera of the front row: it breathes and drifts slowly, pushes in on the captain while he speaks, takes
' a kick from the thunder, and the mouse drag turns it a little (at most 12 degrees) around the stage.
Import util
Import captain

Public Dim camE As Integer
Public Dim shake As Double
Dim yawO, pitO, push As Double

' BuildCamera makes the camera and makes it the listener, so the parrot's voice moves around it.
Public Sub BuildCamera()
    camE = CreateCamera(46)
    CameraRange camE, 0.1, 90
    SoundListener camE
End Sub

' UpdateCamera places the camera for time t. speak (0-1) is how much the captain is talking, dolly (0-1) is the
' opening's pull back, and (dx, dy) is the mouse drag of this frame in pixels while drag is True.
Public Sub UpdateCamera(t As Double, dt As Double, speak As Double, dolly As Double, drag As Boolean, dx As Integer, dy As Integer)
    Dim tx, ty, tz, yw, pt, r, px, py, pz, s As Double
    If drag Then
        yawO = Max(-12.0, Min(12.0, yawO - dx * 0.14))
        pitO = Max(-6.0, Min(6.0, pitO + dy * 0.08))
    Else
        yawO = Approach(yawO, 0, 0.12, dt)
        pitO = Approach(pitO, 0, 0.12, dt)
    End If
    push = Approach(push, speak, 1.1, dt)
    shake = Approach(shake, 0, 7, dt)
    tx = Lerp(0.15, CAPX + 0.3, 0.55 * push)
    ty = 1.5 - 0.2 * push
    tz = 0.0
    yw = (yawO + 1.7 * Sin(t * 0.13) + 0.7 * Sin(t * 0.31)) * PI / 180
    pt = (pitO + 0.9 * Sin(t * 0.17)) * PI / 180
    r = 8.0 - 0.9 * push + 2.4 * dolly + 0.1 * Sin(t * 0.4)
    px = tx + r * Sin(yw) * Cos(pt)
    py = ty + 0.12 + r * Sin(pt) + 0.25 * dolly + 0.04 * Sin(t * 0.9)
    pz = tz + r * Cos(yw) * Cos(pt)
    s = shake * 0.06
    PositionEntity camE, px + s * Sin(t * 61), py + s * Sin(t * 53), pz
    LookAt camE, tx, ty, tz
    CameraFOV camE, 46 + 0.6 * Sin(t * 0.21) - 2 * push
End Sub
