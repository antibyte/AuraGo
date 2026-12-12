' Brass Orrery
' ----------------------------------------------------------------------------
' Shows: a glTF model loaded with LoadMesh, its animation clip (Animate) and its
' named parts (FindChild, CameraPick), a lamp-lit interior (a spot key with soft
' shadows, a point rim, a hemisphere fill and a WorldSky room as the
' environment), haze, bloom, a particle emitter and looping positional sound.
'
' A brass orrery turns on a mahogany table under a pendant lamp at night: six
' planets and a moon on brass arms, meshing gears, a star dial and a glowing
' sun with a small lamp inside that lights the planets' day sides. A 16 s
' opening switches the lamp on and rides beside the Earth. Then drag to orbit,
' use the wheel to zoom, click a planet to follow it and keys 1-3 to set the
' speed; F shows the frame times, Space skips the opening, Esc quits.
Import room
Import night
Import study
Import lights
Import orrery
Import rig

Dim st, dt, frameTime, hintT As Double
Dim hud, wasDown, dragged, lampOn, sunOn As Boolean
Dim cue, t0, t1, tick, ringAt, cpuSum, pressX, pressY, lastMX, lastMY, lastWheel As Integer
Dim cpuRing(63) As Integer
Dim frmRing(63) As Integer
Dim cpuHist(99) As Integer
Dim frmHist(99) As Integer
Dim names() As String = {"THE SUN", "MERCURY", "VENUS", "EARTH", "THE MOON", "MARS", "JUPITER", "SATURN"}
Dim facts() As String = {"the lamp at the centre of it all", "a real year of 88 days", "a real year of 225 days", "a real year of 365 days", "27 days around the Earth", "a real year of 687 days", "a real year of 11.9 years", "a real year of 29.5 years"}
Dim turns() As Integer = {0, 40, 16, 10, 60, 5, 2, 1}
Dim speedNames() As String = {"1/4x", "1x", "4x"}
Dim speedQ() As Integer = {1, 4, 16}

' Cues runs the opening's lamp and clock by show time: the lamp clicks on at 0.5 s and flickers up
' until 1.2 s, the sun wakes from 1.6 s to 3 s, the clockwork winds up from 2 s and ticks from 4 s.
' Unless a key chose a speed, the ride beside the Earth (5.5-12 s) runs at a quarter speed.
Sub Cues()
    Dim f As Double = 0
    If st < 1.3 Then
        If st >= 0.5 Then
            If Not lampOn Then LampClick
            lampOn = True
            f = Ease((st - 0.5) / 0.7)
            If st < 1.2 AndAlso NextRandom(5) = 0 Then f = f * 0.3
        End If
        SetLamp f
    End If
    If st >= 1.6 AndAlso st < 3.2 Then
        If Not sunOn Then WakeChime
        sunOn = True
        SunGlow Ease((st - 1.6) / 1.4)
    End If
    If cue = 0 AndAlso st >= 2 Then
        cue = 1
        If Not userSpeed Then SetSpeed 1
    ElseIf cue = 1 AndAlso st >= 4 Then
        cue = 2
        StartTick
    ElseIf cue = 2 AndAlso st >= 5.5 Then
        cue = 3
        If Not userSpeed AndAlso Not orbit Then SetSpeed 0.25
    ElseIf cue = 3 AndAlso st >= 12 Then
        cue = 4
        If Not userSpeed AndAlso Not orbit Then SetSpeed 1
    End If
End Sub

' EnterOrbit hands the camera to the orbit, gives a skipped slow ride its normal speed back, and
' counts pointer and wheel from where they are now.
Sub EnterOrbit(drift As Boolean)
    StartOrbit drift
    If cue = 3 AndAlso Not userSpeed Then SetSpeed 1
    hintT = 0
    dragged = True
    wasDown = MouseDown(1)
    lastMX = MouseX()
    lastMY = MouseY()
    lastWheel = MouseZ()
End Sub

' MouseOrbit: a drag of more than 5 pixels turns the orbit and the wheel zooms. A press and release
' without a drag is a click: on a planet it chimes and follows that planet, elsewhere it lets go.
Sub MouseOrbit()
    Dim mx As Integer = MouseX()
    Dim my As Integer = MouseY()
    Dim wz As Integer = MouseZ()
    Dim hit As Boolean = MouseHit(1)
    Dim down As Boolean = MouseDown(1)
    Dim i As Integer
    If hit Then
        pressX = mx
        pressY = my
        dragged = False
    End If
    If down AndAlso Abs(mx - pressX) + Abs(my - pressY) > 5 Then dragged = True
    OrbitInput mx - lastMX, my - lastMY, wz - lastWheel, down AndAlso dragged, dt
    If Not down AndAlso (hit OrElse wasDown) AndAlso Not dragged Then
        i = PlanetOf(CameraPick(cam, mx, my))
        If i >= 0 Then PickPlanet i
        SetFocus i
        dragged = True
    End If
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

' Titles: the title card at the bottom left, from 0.8 s to 6.5 s.
Sub Titles()
    Dim a As Double = Min(1.0, Max(0.0, st - 0.8)) * Min(1.0, Max(0.0, 6.5 - st))
    If a <= 0 Then Exit Sub
    SetAlpha a
    TextSize 34
    DrawText 64, 612, "BRASS ORRERY", RGB(255, 226, 180)
    TextSize 14
    DrawText 66, 654, "six planets and a moon on brass arms    one lamp    one clockwork", RGB(206, 188, 162)
    SetAlpha 1
End Sub

' SpeedPips shows the three speeds of keys 1-3 at the top right, the chosen one bright.
Sub SpeedPips()
    Dim i, c As Integer
    SetAlpha 0.5
    Rect 1040, 20, 216, 34, RGB(10, 8, 6)
    SetAlpha 1
    TextSize 14
    DrawText 1052, 29, "SPEED", RGB(170, 150, 120)
    For i = 0 To 2
        If i = speedIx Then c = RGB(255, 214, 150) Else c = RGB(110, 96, 80)
        DrawText 1112 + i * 46, 29, speedNames(i), c
    Next
End Sub

' Card names the followed part, its real year, and how long one turn takes here at this speed.
Sub Card()
    Dim v As Integer
    Dim txt As String = "it stands still while everything turns around it"
    If turns(focus) > 0 Then
        v = 4800 \ (turns(focus) * speedQ(speedIx))
        txt = "here one turn takes " & (v \ 10) & "." & (v Mod 10) & " s at " & speedNames(speedIx)
    End If
    SetAlpha 0.55
    Rect 40, 548, 440, 112, RGB(10, 8, 6)
    SetAlpha 1
    TextSize 26
    DrawText 60, 560, names(focus), RGB(255, 222, 170)
    TextSize 14
    DrawText 62, 600, facts(focus), RGB(214, 196, 170)
    DrawText 62, 624, txt, RGB(214, 196, 170)
End Sub

' Panel is the F key's frame-time panel (P6 Part 0 section 10.3).
Sub Panel()
    SetAlpha 0.6
    Rect 16, 16, 372, 96, RGB(8, 8, 12)
    SetAlpha 1
    TextSize 14
    DrawText 28, 26, "CPU     avg " & Tenths(cpuSum, Min(ringAt, 64)) & " ms    p95 " & Quantile(cpuHist, 95) & " ms", RGB(170, 255, 190)
    DrawText 28, 46, "FRAME   median " & Quantile(frmHist, 50) & " ms", RGB(170, 255, 190)
    DrawText 28, 66, "MOTES   " & Min(spawned, 2340) & " in the beam", RGB(220, 230, 245)
    DrawText 28, 86, "LIGHTS  spot key, rim, sun lamp, fill", RGB(220, 230, 245)
End Sub

' DrawOverlay is the 2D layer: the title card in the opening, the controls hint for five seconds (top
' in the opening, bottom in the orbit), the speed and the followed part's card, and the F panel.
Sub DrawOverlay()
    Dim a As Double = Min(1.0, Max(0.0, 5 - hintT))
    Dim y As Double = 30
    Dim hint As String = "SPACE skip intro      DRAG orbit      WHEEL zoom      CLICK a planet      1 2 3 speed      F stats"
    If orbit Then
        hint = "DRAG orbit      WHEEL zoom      CLICK a planet to follow it      1 2 3 speed      F stats      ESC quit"
        y = 688
        SpeedPips
        If focus >= 0 Then Card
    Else
        Titles
    End If
    If a > 0 Then
        SetAlpha a * 0.45
        Rect 0, y - 12, 1280, 40, RGB(0, 0, 0)
        SetAlpha a
        TextSize 15
        DrawText 640 - Len(hint) * 4.1, y, hint, RGB(240, 226, 200)
        SetAlpha 1
    End If
    If hud Then Panel
End Sub

' The show: build once, then one frame per Flip until Esc. A frame's CPU time runs from the end of
' Flip to the end of the 2D layer (section 10.3).
Screen 1280, 720
BuildRoom
BuildWindow
Furnish
BuildLights
BuildOrrery
MakeCamera
Do
    If KeyHit(KEY_ESCAPE) Then End
    tick = Millisecs()
    Sample t1 - t0, tick - t0
    t0 = tick
    frameTime = DeltaTime()
    dt = Min(0.05, frameTime)
    st += dt
    hintT += dt
    If KeyHit(KEY_F) Then hud = Not hud
    If KeyHit(KEY_1) Then SpeedKey 0
    If KeyHit(KEY_2) Then SpeedKey 1
    If KeyHit(KEY_3) Then SpeedKey 2
    If orbit Then
        MouseOrbit
    ElseIf st >= OPENING OrElse KeyHit(KEY_SPACE) OrElse MouseHit(1) Then
        EnterOrbit st >= OPENING
    End If
    Cues
    UpdateNight st
    UpdateClockFace st
    If st >= 1.2 Then UpdateDust dt
    UpdateClock dt, frameTime
    UpdateCamera st, dt
    RenderWorld cam
    DrawOverlay
    t1 = Millisecs()
    Flip
Loop
