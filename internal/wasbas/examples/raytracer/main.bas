' main.bas - realtime raytracer: spheres, mirror, moving light, shadows, reflections of reflections
' Keys: 1/2/3 resolution (160x90, 320x180, 640x360), LEFT/RIGHT orbit the camera, UP/DOWN zoom, SPACE pauses.
' Everything is traced per pixel in BASIC (sphere, floor, Phong, hard shadows); no host math is used.
Import Scene
Import Tracer

Screen 640, 360
Dim lvlImg(2) As Integer
Dim lvlW(2) As Integer, lvlH(2) As Integer, lvlS(2) As Integer
Dim level As Integer = 1
Dim animT As Double
Dim paused As Boolean
Dim nowMs As Long, lastMs As Long, dtMs As Long
Dim fps As Double

lvlW(0) = 160: lvlH(0) = 90: lvlS(0) = 4
lvlW(1) = 320: lvlH(1) = 180: lvlS(1) = 2
lvlW(2) = 640: lvlH(2) = 360: lvlS(2) = 1
Dim i As Integer
For i = 0 To 2
    lvlImg(i) = CreateImage(lvlW(i), lvlH(i))
Next
SceneInit
TextSize 16

Do
    If KeyHit(KEY_1) Then level = 0
    If KeyHit(KEY_2) Then level = 1
    If KeyHit(KEY_3) Then level = 2
    If KeyHit(KEY_SPACE) Then paused = Not paused
    If KeyDown(KEY_LEFT) Then camA = camA - 0.03
    If KeyDown(KEY_RIGHT) Then camA = camA + 0.03
    If KeyDown(KEY_UP) Then camD = camD - 0.12
    If KeyDown(KEY_DOWN) Then camD = camD + 0.12
    If camD < 5 Then camD = 5
    If camD > 22 Then camD = 22
    If Not paused Then animT = animT + 1 / 60
    SceneUpdate animT
    CameraUpdate
    RenderLevel lvlImg(level), lvlW(level), lvlH(level)
    DrawSprite lvlImg(level), 320, 180, 0, lvlS(level)

    nowMs = Millisecs()
    dtMs = nowMs - lastMs
    lastMs = nowMs
    If dtMs > 0 And dtMs < 2000 Then
        If fps = 0 Then fps = 1000 / dtMs Else fps = fps * 0.92 + (1000 / dtMs) * 0.08
    End If

    Rect 0, 0, 640, 24, RGB(8, 10, 24)
    Rect 0, 340, 640, 20, RGB(8, 10, 24)
    DrawText 8, 4, "AuraGo Raytracer", RGB(255, 235, 170)
    DrawText 250, 4, lvlW(level) & "x" & lvlH(level), RGB(150, 220, 255)
    DrawText 360, 4, CInt(fps) & " fps", RGB(150, 255, 170)
    If paused Then DrawText 450, 4, "PAUSED", RGB(255, 150, 120)
    DrawText 8, 342, "1 2 3 quality   LEFT/RIGHT orbit   UP/DOWN zoom   SPACE pause", RGB(190, 200, 230)
    Flip
Loop
