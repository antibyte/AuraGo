' Phase Rift • fly the divide. Space or right click swaps polarity.
' Original score: Periapsis. Original models and sky in assets/.
Import state
Import world
Import entities
Import combat
Import sprites
Import audio
Import fx

Dim t0, t1, tick, ringAt, cpuSum, lastMX, lastMY As Integer
Dim cpuRing(63) As Integer
Dim frmRing(63) As Integer
Dim cpuHist(99) As Integer
Dim frmHist(99) As Integer
Dim mouseSteer, touchShift, touchNova, padShift, padNova As Boolean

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

Function Quantile(hist() As Integer, q As Integer) As Integer
    Dim n As Integer = Min(ringAt, 64)
    Dim acc, v As Integer
    For v = 0 To 99
        acc += hist(v)
        If acc * 100 >= q * n Then Return v
    Next
    Return 99
End Function

Function Tenths(sum As Integer, n As Integer) As String
    Dim v As Integer
    If n = 0 Then Return "0.0"
    v = (sum * 10 + n \ 2) \ n
    Return (v \ 10) & "." & (v Mod 10)
End Function

Sub TogglePhase()
    If phaseCD > 0 Then Exit Sub
    phase = 1 - phase
    phaseFlash = 1.0
    phaseCD = 0.22
    PlayPhaseShiftSfx
End Sub

Sub NewFlight()
    mode = 1
    mouseSteer = False
    lastMX = MouseX() : lastMY = MouseY()
    touchShift = False : touchNova = False
    ResetGameState
    ResetFlight
    ResetSprites
    ResetCourse
    Announce "Phase Rift engaged"
End Sub

Sub UpdatePlay(stepDt As Double)
    Dim ix, iy, ax, ay As Double
    Dim mx As Integer = MouseX()
    Dim my As Integer = MouseY()

    If KeyDown(KEY_A) OrElse KeyDown(KEY_LEFT) Then ix -= 1.0
    If KeyDown(KEY_D) OrElse KeyDown(KEY_RIGHT) Then ix += 1.0
    If KeyDown(KEY_W) OrElse KeyDown(KEY_UP) Then iy -= 1.0
    If KeyDown(KEY_S) OrElse KeyDown(KEY_DOWN) Then iy += 1.0

    If JoyCount() > 0 Then
        ax = JoyAxis(0, 1)
        ay = JoyAxis(1, 1)
        If Abs(ax) > 0.18 Then ix += ax
        If Abs(ay) > 0.18 Then iy += ay
    End If

    If mx <> lastMX OrElse my <> lastMY Then
        mouseSteer = True
        aimX = ClampD(CDbl(mx), 24.0, SW - 24.0)
        aimY = ClampD(CDbl(my), 24.0, SH - 40.0)
    End If
    lastMX = mx
    lastMY = my

    If TouchCount() > 0 Then
        shipVX = (TouchX(1) - shipX) * 7.5
        shipVY = (TouchY(1) - shipY) * 7.5
        aimX = TouchX(1)
        aimY = Max(80.0, TouchY(1) - 180.0)
    ElseIf Abs(ix) > 0.01 OrElse Abs(iy) > 0.01 Then
        mouseSteer = False
        shipVX += (ix * 460.0 - shipVX) * Min(1.0, stepDt * 11.0)
        shipVY += (iy * 340.0 - shipVY) * Min(1.0, stepDt * 11.0)
        aimX = ClampD(shipX + shipVX * 0.32, 60.0, SW - 60.0)
        aimY = ClampD(shipY - 220.0 + shipVY * 0.2, 60.0, 420.0)
    ElseIf mouseSteer Then
        shipVX += ((mx - shipX) * 5.2 - shipVX) * Min(1.0, stepDt * 9.0)
        shipVY += ((ClampD(CDbl(my), 300.0, 620.0) - shipY) * 5.2 - shipVY) * Min(1.0, stepDt * 9.0)
    Else
        shipVX *= Max(0.0, 1.0 - stepDt * 8.0)
        shipVY *= Max(0.0, 1.0 - stepDt * 8.0)
    End If

    shipX = ClampD(shipX + shipVX * stepDt, 68.0, SW - 68.0)
    shipY = ClampD(shipY + shipVY * stepDt, 260.0, 632.0)

    If KeyHit(KEY_SPACE) OrElse MouseHit(2) OrElse (TouchCount() >= 2 AndAlso Not touchShift) OrElse (JoyCount() > 0 AndAlso JoyDown(1, 1) AndAlso Not padShift) Then TogglePhase
    If KeyHit(KEY_E) OrElse (TouchCount() >= 3 AndAlso Not touchNova) OrElse KeyHit(KEY_SHIFT) OrElse (JoyCount() > 0 AndAlso JoyDown(2, 1) AndAlso Not padNova) Then TriggerOverdrive

    padShift = JoyCount() > 0 AndAlso JoyDown(1, 1)
    padNova = JoyCount() > 0 AndAlso JoyDown(2, 1)
    touchShift = TouchCount() >= 2
    touchNova = TouchCount() >= 3
    fireCD -= stepDt
    If (KeyDown(KEY_J) OrElse KeyDown(KEY_Z) OrElse MouseDown(1) OrElse TouchCount() > 0 OrElse (JoyCount() > 0 AndAlso JoyDown(0, 1))) AndAlso fireCD <= 0 Then
        fireCD = 0.14
        FireBolt
    End If
End Sub

Screen SW, SH
SetFPS 60
simdFlag = SIMDActive()
LoadBest
ResetGameState
InitAudio
BuildTitle
Do
    If KeyHit(KEY_ESCAPE) Then
        StopAllAudio
        End
    End If
    If KeyHit(KEY_M) Then ToggleAudio
    If KeyHit(KEY_SPACE) OrElse MouseHit(1) OrElse TouchCount() > 0 OrElse (JoyCount() > 0 AndAlso JoyDown(0, 1)) Then Exit Do
    dt = Min(0.05, DeltaTime())
    t += dt
    UpdateAudio dt
    FlyTitle
    DrawTitleOverlay
    Flip
Loop
CloseTitle
BuildWorld
InitEntities
InitSprites
NewFlight

Do
    If KeyHit(KEY_ESCAPE) Then Exit Do
    tick = Millisecs()
    Sample t1 - t0, tick - t0
    t0 = tick

    dt = Min(0.05, DeltaTime())
    If KeyHit(KEY_F) Then hud = Not hud
    If KeyHit(KEY_C) AndAlso mode = 1 Then CycleCamera
    If KeyHit(KEY_M) Then ToggleAudio
    If KeyHit(KEY_V) Then
        voiceOn = Not voiceOn
        If voiceOn Then Announce "Voice Online" Else StopSpeech
    End If

    If KeyHit(KEY_R) OrElse (mode = 3 AndAlso (KeyHit(KEY_SPACE) OrElse MouseHit(1) OrElse TouchCount() > 0)) Then
        NewFlight
    ElseIf mode <> 3 AndAlso KeyHit(KEY_P) Then
        mode = 3 - mode
    End If

    If mode = 1 Then
        t += dt
        phaseFlash = Max(0.0, phaseFlash - dt * 2.2)
        phaseCD = Max(0.0, phaseCD - dt)
        hitFlash = Max(0.0, hitFlash - dt * 2.4)
        shake = Max(0.0, shake - dt * 2.6)
        overdriveT = Max(0.0, overdriveT - dt * 1.4)
        invulnT = Max(0.0, invulnT - dt)
        If comboT > 0 Then
            comboT -= dt
            If comboT <= 0 Then
                combo = 0
                mult = 1
            End If
        End If

        UpdatePlay dt
        UpdateWorld dt
        UpdateEntities dt
        UpdateSprites dt
    End If

    UpdateAudio dt
    RenderWorld cam
    DrawFlightLights
    DrawSprites2D
    If mode = 1 Then DrawPopups dt
    DrawHUD Tenths(cpuSum, Min(ringAt, 64)), Quantile(frmHist, 95), Quantile(frmHist, 50)
    If mode = 2 OrElse mode = 3 Then DrawStateOverlay
    If hud Then
        SolveRibbon t, Min(1.0, 0.25 + lvlBass * 0.7 + phaseFlash * 0.4)
        DrawRibbon
        DrawSpectrum
    End If
    t1 = Millisecs()
    Flip
Loop

SaveBest
StopAllAudio
