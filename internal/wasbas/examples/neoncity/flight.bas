' flight.bas - the camera: a 60 s Catmull-Rom flyover with two closed splines of 12 points, 5 s apart, one
' for the eye and one for the aim: a skyline approach from the south, the dive into the main avenue,
' a canyon run beside two platoons of cars, a rise along the west face of one tower (16 m off, aim
' up to 28 degrees) that crests over its roof and looks down on the city, a pass over the landmark
' crowns and a swing back to the start; and free flight (C), steered with W A S D Q E, the arrow keys
' or a drag. Only + - * / and Sqr move the camera, so the model log is exact and the whoosh test sees
' the same positions in Go and Node. The points were checked against the tower data: 8.3 m or more
' from every tower in the avenue, 13 m or more from the other towers and 12.9 m from the hero tower
' during the rise and the pass.

Public Const LOOPLEN = 60
Public Dim cam As Integer
Public Dim freeMode As Boolean
Public Dim camX, camY, camZ, velX, velZ As Double
Dim ptX() As Double = {90, 60, 25, 0, -1, -1, 0.5, -2, -3.5, 0, -1, -10}
Dim ptY() As Double = {90, 84, 76, 50, 24, 22, 22, 30, 88, 160, 162, 150}
Dim ptZ() As Double = {560, 470, 395, 300, 190, 105, 22, -56, -68, -70, 70, 300}
Dim aimPX() As Double = {0, 0, 0, 0, 0, 0, 0.5, 24, 24, 60, 60, 30}
Dim aimPY() As Double = {130, 125, 80, 34, 27, 28, 56, 50, 108, 135, 146, 135}
Dim aimPZ() As Double = {0, 0, 150, 190, 100, 30, -25, -84, -96, -25, 30, -20}
Dim aimX, aimY, aimZ, dirX, dirY, dirZ As Double

' MakeCamera makes the camera; the positional sounds are heard from it.
Public Sub MakeCamera()
    cam = CreateCamera(60)
    CameraRange cam, 0.5, 1500
    SoundListener cam
End Sub

' Spline is the closed Catmull-Rom curve through the 12 values of a at u (0-12, 5 s a span).
Function Spline(a() As Double, u As Double) As Double
    Dim i As Integer = CInt(Int(u))
    Dim f As Double = u - i
    Dim p0 As Double = a((i + 11) Mod 12)
    Dim p1 As Double = a(i Mod 12)
    Dim p2 As Double = a((i + 1) Mod 12)
    Dim p3 As Double = a((i + 2) Mod 12)
    Return 0.5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (3 * p1 - p0 - 3 * p2 + p3) * f * f * f)
End Function

' Flyover places the camera at show time st: the eye and the aim on their own splines, and the
' velocity for the rain.
Public Sub Flyover(st As Double)
    Dim u As Double = (st - Int(st / LOOPLEN) * LOOPLEN) / 5
    Dim nx, nz As Double
    camX = Spline(ptX, u)
    camY = Spline(ptY, u)
    camZ = Spline(ptZ, u)
    aimX = Spline(aimPX, u)
    aimY = Spline(aimPY, u)
    aimZ = Spline(aimPZ, u)
    nx = Spline(ptX, u + 0.02)
    nz = Spline(ptZ, u + 0.02)
    velX = (nx - camX) * 10
    velZ = (nz - camZ) * 10
    PositionEntity cam, camX, camY, camZ
    LookAt cam, aimX, aimY, aimZ
End Sub

' EnterFree starts free flight at the flyover's pose, looking where it looked.
Public Sub EnterFree()
    Dim n As Double
    dirX = aimX - camX
    dirY = aimY - camY
    dirZ = aimZ - camZ
    n = Sqr(dirX * dirX + dirY * dirY + dirZ * dirZ)
    If n < 0.001 Then
        dirX = 0
        dirY = 0
        dirZ = -1
    Else
        dirX = dirX / n
        dirY = dirY / n
        dirZ = dirZ / n
    End If
    freeMode = True
End Sub

' FlyFree steers free flight: Left/Right and a sideways drag turn by the small-angle rotation
' (c = 1 - a*a/2, s = a), Up/Down and a vertical drag tilt (kept within +-0.85), W S A D Q E move at
' 30 m/s (Shift 90), and the camera stays inside the city box, 3-400 m up.
Public Sub FlyFree(dt As Double, mdx As Integer, mdy As Integer, held As Boolean)
    Dim a As Double = 0
    Dim v As Double = 30
    Dim c, s, nx, h, ox, oz As Double
    If KeyDown(KEY_LEFT) Then a += 1.2 * dt
    If KeyDown(KEY_RIGHT) Then a -= 1.2 * dt
    If KeyDown(KEY_UP) Then dirY += 0.8 * dt
    If KeyDown(KEY_DOWN) Then dirY -= 0.8 * dt
    If held Then
        a -= mdx * 0.004
        dirY -= mdy * 0.004
    End If
    c = 1 - a * a / 2
    s = a
    nx = dirX * c + dirZ * s
    dirZ = dirZ * c - dirX * s
    dirX = nx
    dirY = Max(-0.85, Min(0.85, dirY))
    h = Sqr(dirX * dirX + dirZ * dirZ)
    dirX = dirX / h * Sqr(1 - dirY * dirY)
    dirZ = dirZ / h * Sqr(1 - dirY * dirY)
    h = Sqr(dirX * dirX + dirZ * dirZ)
    If KeyDown(KEY_SHIFT) Then v = 90
    ox = camX
    oz = camZ
    If KeyDown(KEY_W) Then
        camX += dirX * v * dt
        camY += dirY * v * dt
        camZ += dirZ * v * dt
    End If
    If KeyDown(KEY_S) Then
        camX -= dirX * v * dt
        camY -= dirY * v * dt
        camZ -= dirZ * v * dt
    End If
    If KeyDown(KEY_D) Then
        camX -= dirZ / h * v * dt
        camZ += dirX / h * v * dt
    End If
    If KeyDown(KEY_A) Then
        camX += dirZ / h * v * dt
        camZ -= dirX / h * v * dt
    End If
    If KeyDown(KEY_E) Then camY += v * dt
    If KeyDown(KEY_Q) Then camY -= v * dt
    camX = Max(-650.0, Min(650.0, camX))
    camY = Max(3.0, Min(400.0, camY))
    camZ = Max(-650.0, Min(650.0, camZ))
    velX = (camX - ox) / Max(0.008, dt)
    velZ = (camZ - oz) / Max(0.008, dt)
    PositionEntity cam, camX, camY, camZ
    LookAt cam, camX + dirX, camY + dirY, camZ + dirZ
End Sub
