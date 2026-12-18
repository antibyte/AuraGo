' main.bas - Ray Cores: a ray tracer on several CPU cores at once (Parallel For)
' Keys: 1-8 number of cores, B measures the one-core baseline, SPACE pauses the animation (rendering goes on).
' Shade (shade.bas) is a pure function, so the 180 rows of every frame are traced on all chosen cores in parallel.
' The first frame is a quick preview. Without a clock (the gallery test, headless runs) one ray per pixel and every second row keep the run within the step budget.
' The recorded frames of the gallery test must not depend on the machine: HUD numbers show "--" without a clock,
' and the core boxes assume eight cores until a clock exists (then they follow CpuCount).
Import Shade

Screen 640, 360
Const TG_PI = 3.141592653589793
Dim img(179, 319) As Integer
Dim pic As Integer = CreateImage(320, 180)
Dim x As Integer, y As Integer
Dim sel As Integer = 8, active As Integer, lastActive As Integer, cap As Integer = 8, eff As Integer
Dim clock As Boolean, paused As Boolean
Dim animT As Double, stepT As Double
Dim frameNo As Integer, baseLeft As Integer, stride As Integer
Dim tFrame As Double, tLast As Double, tA As Double, tB As Double
Dim renderMs As Double, avgMs As Double, baseMs As Double, baseSum As Double, fps As Double, speed As Double

' SinR returns sin(v) for any v in radians (range reduction and an odd polynomial, no host math).
Function SinR(v As Double) As Double
    Dim r As Double, r2 As Double
    r = v - 2 * TG_PI * Int(v / (2 * TG_PI) + 0.5)
    If r > TG_PI / 2 Then r = TG_PI - r
    If r < -TG_PI / 2 Then r = -TG_PI - r
    r2 = r * r
    Return r * (1 + r2 * (-1 / 6 + r2 * (1 / 120 + r2 * (-1 / 5040 + r2 * (1 / 362880 + r2 * (-1 / 39916800))))))
End Function

Function CosR(v As Double) As Double
    Return SinR(v + TG_PI / 2)
End Function

Sub SetBall(k As Integer, r As Double, cr As Double, cg As Double, cb As Double, refl As Double)
    spr(k) = r: spr2(k) = r * r
    spcr(k) = cr: spcg(k) = cg: spcb(k) = cb
    sprf(k) = refl
End Sub

Sub SceneInit()
    SetBall 0, 1.15, 0.9, 0.93, 1, 0.82
    SetBall 1, 0.55, 0.92, 0.1, 0.08, 0.2
    SetBall 2, 0.5, 0.96, 0.7, 0.12, 0.42
    SetBall 3, 0.45, 0.1, 0.72, 0.28, 0.16
    SetBall 4, 0.7, 0.14, 0.34, 0.95, 0.3
    SetBall 5, 0.32, 0.95, 0.92, 0.98, 0.55
End Sub

' SceneUpdate places spheres, sun and camera for the animation time t (seconds).
Sub SceneUpdate(t As Double)
    Dim a As Double, l As Double, ca As Double, e As Double
    spx(0) = 0: spz(0) = 6: spy(0) = 1.2 + 0.16 * SinR(t * 1.4)
    a = t * 0.8
    spx(1) = 2.8 * CosR(a): spz(1) = 6 + 2.8 * SinR(a): spy(1) = 0.58 + 0.14 * SinR(t * 2.2)
    spx(2) = -2.8 * CosR(a): spz(2) = 6 - 2.8 * SinR(a): spy(2) = 0.52 + 0.14 * SinR(t * 2.2 + 3)
    a = -t * 0.5 + 1.2
    spx(3) = 4.2 * CosR(a): spz(3) = 6 + 4.2 * SinR(a): spy(3) = 0.47 + 0.25 * (1 + SinR(t * 1.7))
    a = t * 0.33 + 3.9
    spx(4) = 5.4 * CosR(a): spz(4) = 6 + 5.4 * SinR(a): spy(4) = 0.72 + 0.12 * SinR(t * 1.1 + 1)
    a = t * 1.9
    spx(5) = 1.9 * CosR(a): spz(5) = 6 + 1.9 * SinR(a): spy(5) = 1.9 + 0.5 * SinR(t * 1.3)
    ' The sun circles the scene; shadows and the glow in the sky follow it.
    a = t * 0.42 + 0.6: e = 0.62 + 0.2 * SinR(t * 0.31)
    sux = CosR(a) * CosR(e): suy = SinR(e): suz = SinR(a) * CosR(e)
    lgx = 30 * sux: lgy = 30 * suy: lgz = 6 + 30 * suz
    ' The camera drifts around the scene on a slow arc.
    ca = 0.45 * SinR(t * 0.23) + 0.1
    cpx = 7.6 * SinR(ca): cpy = 2.5 + 0.4 * SinR(t * 0.17): cpz = 6 - 7.6 * CosR(ca)
    cfx = -cpx: cfy = 1.1 - cpy: cfz = 6 - cpz
    l = 1 / Sqr(cfx * cfx + cfy * cfy + cfz * cfz)
    cfx = cfx * l: cfy = cfy * l: cfz = cfz * l
    l = 1 / Sqr(cfx * cfx + cfz * cfz)
    crx = cfz * l: crz = -cfx * l
    cux = cfy * crz: cuy = cfz * crx - cfx * crz: cuz = -cfy * crx
End Sub

' Present copies the traced rows into the image (the serial part of a frame) and draws it at double size.
Sub Present()
    For y = 0 To RC_H - 1
        For x = 0 To RC_W - 1
            SetPixel pic, x, y, img(y, x)
        Next
    Next
    DrawSprite pic, 320, 180, 0, 2
End Sub

' Num1 writes v with one decimal.
Function Num1(v As Double) As String
    Dim n As Integer = CInt(v * 10)
    Return (n \ 10) & "." & (n Mod 10)
End Function

Sub DrawHud()
    Dim i As Integer, c As Integer, bw As Integer
    Dim lit As Integer
    Rect 0, 0, 640, 26, RGB(8, 10, 24)
    Rect 0, 296, 640, 64, RGB(8, 10, 24)
    Rect 0, 296, 640, 1, RGB(70, 90, 150)
    TextSize 18
    DrawText 10, 4, "RAY CORES", RGB(255, 226, 150)
    TextSize 14
    DrawText 130, 7, "Parallel For ray tracer", RGB(130, 150, 200)
    If baseLeft > 0 Then DrawText 440, 7, "MEASURING 1-CORE BASELINE", RGB(255, 170, 110)
    ' Row 1: the cores, the frame time and the frame rate.
    DrawText 10, 304, "CORES", RGB(150, 170, 220)
    For i = 1 To 8
        If i <= eff Then c = RGB(255, 210, 90) Else c = RGB(40, 48, 80)
        If i > cap Then c = RGB(22, 26, 44)
        Rect 70 + (i - 1) * 24, 303, 20, 16, c
        If i <= eff Then Rect 70 + (i - 1) * 24, 303, 20, 3, RGB(255, 245, 190)
    Next
    DrawText 276, 304, eff & " of " & cap, RGB(255, 226, 150)
    DrawText 350, 304, "RENDER", RGB(150, 170, 220)
    If avgMs > 0 Then DrawText 414, 304, Num1(avgMs) & " ms", RGB(150, 255, 170) Else DrawText 414, 304, "-- ms", RGB(150, 255, 170)
    DrawText 500, 304, "FPS", RGB(150, 170, 220)
    If fps > 0 Then DrawText 536, 304, CInt(fps) & "", RGB(150, 220, 255) Else DrawText 536, 304, "--", RGB(150, 220, 255)
    ' Row 2: the speed-up as a number and as a bar with one tick per core.
    DrawText 10, 324, "SPEED-UP", RGB(150, 170, 220)
    bw = 340
    Rect 100, 325, bw, 12, RGB(26, 32, 60)
    If speed > 0 Then
        lit = CInt(Min(speed, 8) * bw / 8)
        Rect 100, 325, lit, 12, RGB(90, 220, 140)
        Rect 100, 325, lit, 3, RGB(190, 255, 210)
    End If
    For i = 1 To 8
        Rect 100 + i * bw \ 8 - 1, 325, 1, 12, RGB(8, 10, 24)
    Next
    Rect 100 + eff * bw \ 8 - 2, 321, 3, 20, RGB(255, 210, 90)
    If speed > 0 Then DrawText 452, 322, Num1(speed) & "x", RGB(190, 255, 210) Else DrawText 452, 322, "--", RGB(190, 255, 210)
    If baseMs > 0 Then DrawText 505, 324, "1 core " & Num1(baseMs) & " ms", RGB(120, 135, 180) Else DrawText 505, 324, "press B: baseline", RGB(120, 135, 180)
    ' Row 3: the keys.
    DrawText 10, 342, "1-8 cores     B baseline     SPACE pause", RGB(190, 200, 230)
    If paused Then DrawText 530, 342, "PAUSED", RGB(255, 150, 120)
End Sub

SceneInit
Do
    If KeyHit(KEY_1) Then sel = 1
    If KeyHit(KEY_2) Then sel = 2
    If KeyHit(KEY_3) Then sel = 3
    If KeyHit(KEY_4) Then sel = 4
    If KeyHit(KEY_5) Then sel = 5
    If KeyHit(KEY_6) Then sel = 6
    If KeyHit(KEY_7) Then sel = 7
    If KeyHit(KEY_8) Then sel = 8
    If KeyHit(KEY_SPACE) Then paused = Not paused
    If KeyHit(KEY_B) Or (frameNo = 45 And baseMs = 0 And clock) Then baseLeft = 4: baseSum = 0
    frameNo = frameNo + 1

    active = sel
    If baseLeft > 0 Then active = 1
    If active <> lastActive Then avgMs = 0
    lastActive = active
    UseCores active
    eff = Min(active, cap)

    tFrame = Timer
    stepT = tFrame - tLast
    tLast = tFrame
    If stepT > 0 And stepT < 2 Then
        If fps = 0 Then fps = 1 / stepT Else fps = fps * 0.9 + 0.1 / stepT
    End If
    If stepT <= 0 Or stepT > 0.25 Then stepT = 1 / 30
    If Not paused Then animT = animT + stepT
    SceneUpdate animT

    stride = 1
    If frameNo = 1 Then stride = 16
    aa = 1
    If clock Then aa = 4 Else If frameNo > 1 Then stride = 2
    tA = Timer
    Parallel For y = 0 To RC_H - 1
        For x = 0 To RC_W - 1
            If y Mod stride = 0 Then img(y, x) = Shade(x, y) Else img(y, x) = 0
        Next
    Next
    tB = Timer
    renderMs = (tB - tA) * 1000
    If renderMs < 0 Then renderMs = 0
    If renderMs > 0 Then clock = True
    If renderMs > 0 And stride = 1 Then
        cap = Min(8, CpuCount())
        If avgMs = 0 Then avgMs = renderMs Else avgMs = avgMs * 0.85 + renderMs * 0.15
        If baseLeft > 0 Then
            If baseLeft <= 3 Then baseSum = baseSum + renderMs
            baseLeft = baseLeft - 1
            If baseLeft = 0 Then baseMs = baseSum / 3
        End If
    Else
        baseLeft = 0
    End If
    speed = 0
    If baseMs > 0 And avgMs > 0 Then speed = baseMs / avgMs

    ' The first frame is a quick preview with every sixteenth row, so a picture shows while the workers start.
    If stride > 1 Then
        For y = 0 To RC_H - 1
            For x = 0 To RC_W - 1
                img(y, x) = img(y - y Mod stride, x)
            Next
        Next
        avgMs = 0: renderMs = 0
    End If
    Present
    DrawHud
    Flip
Loop
