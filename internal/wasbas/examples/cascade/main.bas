' Domino Cascade
' ----------------------------------------------------------------------------
' Shows: a 3D world at golden hour (WorldSun, soft shadows, bloom, fog and a
' polished floor texture made with SetPixel and CreateTexture), about 440 Rapier
' bodies, contact sounds placed in 3D with their volume from the closing speed,
' dust and spark emitters, picking, and a scripted opening. Five modules.
'
' One steel ball rolls down a ramp and tips 377 dominoes: a black lead-in, a
' rainbow spiral and three ivory rays that split at brass splitters. The last
' domino rings a gong, and the marble tower answers with 48 glass marbles. A
' 20 s opening films it (crane, dolly, close-up, top-down reveal). Then drag to
' orbit, use the wheel to zoom, click to drop a marble; R resets, F shows the
' frame times, Space skips the opening, Esc quits.
Import layout
Import scene
Import impacts
Import shots

Dim st, dt, hintT As Double
Dim hud, started, wasDown, dragged As Boolean
Dim t0, t1, tick, ringAt, cpuSum, pressX, pressY, lastMX, lastMY, lastWheel As Integer
Dim cpuRing(63) As Integer
Dim frmRing(63) As Integer
Dim cpuHist(99) As Integer
Dim frmHist(99) As Integer
Dim shotNames() As String = {"I   CRANE", "II   DOLLY", "III   CLOSE-UP", "IV   REVEAL"}

' NewShow builds the course and restarts the show clock; the camera mode stays.
Sub NewShow()
    BuildScene
    ResetImpacts
    ResetShots
    st = 0
    started = False
End Sub

' EnterOrbit hands the camera to the orbit; pointer and wheel count from where they are now.
Sub EnterOrbit(drift As Boolean)
    StartOrbit drift
    hintT = 0
    dragged = True
    wasDown = MouseDown(1)
    lastMX = MouseX()
    lastMY = MouseY()
    lastWheel = MouseZ()
End Sub

' MouseOrbit: a drag of more than 6 pixels turns the orbit and the wheel zooms. A press and release
' without a drag is a click: a marble drops where the pointer's ray meets the scene.
Sub MouseOrbit()
    Dim mx As Integer = MouseX()
    Dim my As Integer = MouseY()
    Dim wz As Integer = MouseZ()
    Dim hit As Boolean = MouseHit(1)
    Dim down As Boolean = MouseDown(1)
    If hit Then
        pressX = mx
        pressY = my
        dragged = False
    End If
    If down Then
        If Abs(mx - pressX) + Abs(my - pressY) > 6 Then dragged = True
        If dragged Then OrbitInput mx - lastMX, my - lastMY, 0
    ElseIf (hit OrElse wasDown) AndAlso Not dragged Then
        If CameraPick(cam, mx, my) <> 0 Then DropMarble PickedX(), PickedY(), PickedZ()
        dragged = True
    End If
    If wz <> lastWheel Then OrbitInput 0, 0, wz - lastWheel
    lastWheel = wz
    lastMX = mx
    lastMY = my
    wasDown = down
End Sub

' Sample keeps the CPU and frame times (ms) of the last 64 frames in rings with histograms.
Sub Sample(cpu As Integer, frm As Integer)
    Dim j As Integer = ringAt Mod 64
    If ringAt >= 64 Then
        cpuSum -= cpuRing(j)
        cpuHist(cpuRing(j)) -= 1
        frmHist(frmRing(j)) -= 1
    End If
    cpuRing(j) = Max(0, Min(99, cpu))
    frmRing(j) = Max(0, Min(99, frm))
    cpuSum += cpuRing(j)
    cpuHist(cpuRing(j)) += 1
    frmHist(frmRing(j)) += 1
    ringAt += 1
End Sub

' Quantile is the smallest ms value that at least q percent of the sampled frames do not exceed.
Function Quantile(hist() As Integer, q As Integer) As Integer
    Dim n As Integer = Min(ringAt, 64)
    Dim acc, v As Integer
    For v = 0 To 99
        acc += hist(v)
        If acc * 100 >= q * n Then Return v
    Next
    Return 99
End Function

' Tenths writes sum / n with one decimal, from integers only.
Function Tenths(sum As Integer, n As Integer) As String
    Dim v As Integer
    If n = 0 Then Return "0.0"
    v = (sum * 10 + n \ 2) \ n
    Return (v \ 10) & "." & (v Mod 10)
End Function

' Titles: the shot name in the top bar, and the title card in the bottom bar for the first 5 s.
Sub Titles()
    Dim a As Double = Min(1.0, Max(0.0, (st - 0.3) / 0.9)) * Min(1.0, Max(0.0, 5 - st))
    TextSize 13
    DrawText 1104, 32, shotNames(Max(0, shot)), RGB(150, 140, 128)
    If a <= 0 Then Exit Sub
    SetAlpha a
    TextSize 34
    DrawText 64, 652, "DOMINO CASCADE", RGB(255, 236, 208)
    TextSize 14
    DrawText 66, 694, domCount & " dominoes    " & (TRAY + 1) & " marbles    " & bodyCount & " bodies    one push", RGB(200, 188, 170)
    SetAlpha 1
End Sub

' Counter shows the fallen dominoes in the orbit.
Sub Counter()
    SetAlpha 0.55
    Rect 1032, 664, 224, 36, RGB(10, 10, 14)
    SetAlpha 1
    TextSize 18
    DrawText 1046, 672, "FALLEN  " & fallenCount & " / " & domCount, RGB(255, 226, 170)
End Sub

' Panel is the F key's frame-time panel (P6 Part 0 section 10.3).
Sub Panel(y0 As Double)
    SetAlpha 0.6
    Rect 16, y0, 372, 96, RGB(8, 8, 12)
    SetAlpha 1
    TextSize 14
    DrawText 28, y0 + 10, "CPU     avg " & Tenths(cpuSum, Min(ringAt, 64)) & " ms    p95 " & Quantile(cpuHist, 95) & " ms", RGB(170, 255, 190)
    DrawText 28, y0 + 30, "FRAME   median " & Quantile(frmHist, 50) & " ms", RGB(170, 255, 190)
    DrawText 28, y0 + 50, "BODIES  " & bodyCount & "    SOUNDS " & voices & " this frame", RGB(220, 230, 245)
    DrawText 28, y0 + 70, "FALLEN  " & fallenCount & " / " & domCount, RGB(220, 230, 245)
End Sub

' DrawOverlay is the 2D layer over the 3D frame: letterbox bars and titles in the opening, the
' controls hint for five seconds, the counter in the orbit, and the F panel.
Sub DrawOverlay()
    Dim bar, a As Double
    Dim hint As String = "SPACE skip intro      DRAG orbit      WHEEL zoom      CLICK drop a marble      R reset      F stats"
    bar = 76
    If orbit Then
        bar = Max(0.0, 76 - hintT * 95)
        hint = "DRAG orbit      WHEEL zoom      CLICK drop a marble      R reset      F stats      ESC quit"
    End If
    If bar > 0 Then
        Rect 0, 0, 1280, bar, RGB(0, 0, 0)
        Rect 0, 720 - bar, 1280, bar, RGB(0, 0, 0)
    End If
    If Not orbit Then Titles
    a = Min(1.0, Max(0.0, 5 - hintT))
    If a > 0 Then
        TextSize 15
        If orbit Then
            SetAlpha a * 0.45
            Rect 0, 676, 1280, 40, RGB(0, 0, 0)
            SetAlpha a
            DrawText 640 - Len(hint) * 4.1, 688, hint, RGB(240, 230, 214)
        Else
            SetAlpha a
            DrawText 640 - Len(hint) * 4.1, 30, hint, RGB(190, 180, 166)
        End If
        SetAlpha 1
    End If
    If orbit Then Counter
    If hud Then Panel bar + 14
End Sub

' The show: build once, then one frame per Flip until Esc. A frame's CPU time runs from the end of
' Flip to the end of the 2D layer (section 10.3).
Screen 1280, 720
LoadSounds
MakeTiles
NewShow
Do
    If KeyHit(KEY_ESCAPE) Then End
    tick = Millisecs()
    Sample t1 - t0, tick - t0
    t0 = tick
    dt = Min(0.05, DeltaTime())
    st += dt
    hintT += dt
    If KeyHit(KEY_F) Then hud = Not hud
    If KeyHit(KEY_R) Then NewShow
    If orbit Then
        MouseOrbit
    ElseIf st >= OPENING OrElse KeyHit(KEY_SPACE) OrElse MouseHit(1) Then
        EnterOrbit st >= OPENING
    End If
    If Not started AndAlso st >= 1.5 Then
        ReleaseStarter
        started = True
    End If
    PhysicsStep
    HandleImpacts st
    UpdateFinale st, dt
    UpdateRolls st
    TrackFallen
    UpdateCamera st, dt
    RenderWorld cam
    DrawOverlay
    t1 = Millisecs()
    Flip
Loop
