' main.bas - Voxel Flight: loop, keys, flight model and HUD
' Shows: a procedurally built landscape rendered column by column with a y-buffer,
' about 64,000 SetPixel calls per frame, integer fixed-point sampling and four modules.
' Controls: LEFT/RIGHT turn, UP/DOWN climb or descend, W/S speed, M engine sound, 1/2 resolution, Esc quits.
Import trig
Import terrain
Import colours
Import mips
Import render

Const SPEEDMIN = 0.4
Const SPEEDMAX = 3.2
Const CLIMBMIN = 14
Const CLIMBMAX = 130

Dim camX As Double = 128
Dim camY As Double = 128
Dim camZ As Double
Dim heading As Double = 0.55
Dim turnRate As Double
Dim speed As Double = 1.3
Dim cruiseAlt As Double = 42
Dim groundSm As Double
Dim horizon As Double = 96
Dim lastZ As Double
Dim vzSm As Double
Dim travel As Double
Dim frame As Integer
Dim quiet As Boolean
Dim enginePitch As Integer = -1
Dim lastTick As Integer
Dim fps As Double = 60
Dim fx, fy As Double

' LookAhead is the highest ground in a short stretch in front of the camera.
Function LookAhead() As Double
    Dim best, d As Double
    best = GroundF(camX, camY)
    For d = 8 To 64 Step 8
        best = Max(best, GroundF(camX + fx * d * speed, camY + fy * d * speed))
    Next
    Return best
End Function

Sub WrapCamera()
    If camX >= 256 Then camX -= 256
    If camX < 0 Then camX += 256
    If camY >= 256 Then camY -= 256
    If camY < 0 Then camY += 256
End Sub

' Fly applies the keys and moves the camera one frame. The auto-pilot lifts
' the camera over hills it sees coming and eases it down over valleys.
Sub Fly()
    Dim turnTarget, vz, floorZ, ahead As Double
    turnTarget = 0
    If KeyDown(KEY_LEFT) Then turnTarget = -0.024
    If KeyDown(KEY_RIGHT) Then turnTarget = 0.024
    turnRate += (turnTarget - turnRate) * 0.07
    heading += turnRate
    If KeyDown(KEY_UP) Then cruiseAlt = Min(CLIMBMAX, cruiseAlt + 0.7)
    If KeyDown(KEY_DOWN) Then cruiseAlt = Max(CLIMBMIN, cruiseAlt - 0.7)
    If KeyDown(KEY_W) Then speed = Min(SPEEDMAX, speed + 0.02)
    If KeyDown(KEY_S) Then speed = Max(SPEEDMIN, speed - 0.02)
    fx = Sine(heading)
    fy = Cosine(heading)
    travel += speed
    camX += fx * speed
    camY += fy * speed
    WrapCamera
    ahead = LookAhead()
    If ahead > groundSm Then
        groundSm += (ahead - groundSm) * 0.09
    Else
        groundSm += (ahead - groundSm) * 0.03
    End If
    camZ += (groundSm + cruiseAlt - camZ) * 0.05
    floorZ = Max(GroundF(camX, camY), GroundF(camX + fx * 4, camY + fy * 4)) + 7
    If camZ < floorZ Then camZ += (floorZ - camZ) * 0.75
    vz = camZ - lastZ
    lastZ = camZ
    vzSm += (vz - vzSm) * 0.2
    horizon += (96 - vzSm * 22 - horizon) * 0.08
End Sub

' Hud draws a dark strip at the top and at the bottom with the readouts.
Sub Hud()
    Dim tick, dt As Integer
    tick = Millisecs()
    dt = tick - lastTick
    lastTick = tick
    If dt > 0 Then fps += (1000 / dt - fps) * 0.1
    SetAlpha 0.55
    Rect 0, 0, 640, 26, RGB(4, 8, 20)
    Rect 0, 378, 640, 22, RGB(4, 8, 20)
    SetAlpha 1
    DrawText 12, 6, "VOXEL FLIGHT", RGB(255, 226, 150)
    DrawText 180, 6, "speed " & CInt(speed * 90) & " kn", RGB(220, 230, 245)
    DrawText 320, 6, "alt " & CInt(camZ - WATERLEVEL) & " m", RGB(220, 230, 245)
    DrawText 450, 6, "agl " & CInt(camZ - GroundAt(camX, camY)) & " m", RGB(220, 230, 245)
    DrawText 540, 6, CInt(fps) & " fps", RGB(140, 255, 160)
    DrawText 560, 383, resW & "x" & resH, RGB(255, 226, 150)
    DrawText 12, 383, "Arrows fly  W/S speed  M sound  1/2 res  Esc quit", RGB(170, 185, 210)
End Sub

Screen 640, 400
SynthPatch 1, "saw"
SynthFilter 1, "lowpass", 280, 1.9
SynthEnvelope 1, 220, 340, 0.68, 310
SynthEffect 1, "tremolo", 0.38, 22
SynthPatch 2, "noise"
SynthFilter 2, "bandpass", 760, 1.3
SynthEnvelope 2, 250, 340, 0.67, 350
InitRender
BuildTerrain
BuildColours
MipBuild
camZ = GroundAt(camX, camY) + cruiseAlt
groundSm = GroundAt(camX, camY)
lastZ = camZ
lastTick = Millisecs()
Do
    If KeyHit(KEY_ESCAPE) Then End
    If KeyHit(KEY_1) Then SetResolution 0
    If KeyHit(KEY_2) Then SetResolution 1
    Fly
    If KeyHit(KEY_M) Then
        quiet = Not quiet
        SynthStop
        enginePitch = -1
    End If
    If Not quiet AndAlso enginePitch <> CInt(speed * 4) Then
        enginePitch = CInt(speed * 4)
        SynthStop
        SynthNote 1, 30 + enginePitch, 0, 0.24
        SynthNote 2, 45, 0, 0.24 + speed / 10
    End If
    DrawView camX, camY, camZ, heading, horizon, travel, frame
    DrawSprite view, 320, 200, 0, viewScale
    Hud
    frame += 1
    Flip
Loop
