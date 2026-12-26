' Aether | A turntable for thirty world-space effects.
' Drag to orbit, click the ribbon or press Left / Right to choose a preset.
' ShowEffect contains the only effect call. Everything else builds the stage and controls.
Const GOLD = &HFFBD66
Const TXT = &HEEF4FF
Const MUTE = &HA7B6D7
Dim cam, selected, lastX, lastY, hue, mx, my As Integer
Dim pointer, dragging, frozen, autoOrbit, slow As Boolean
Dim azimuth As Double = 0.27
Dim elevation As Double = 0.31
Dim elapsed As Double = 0.28
Dim dt As Double
Dim title As String
Dim colors() As Integer = {-1, &H7A6AFF, &H26E4F9, &HFF4339, &HFFD777}

Sub Disc(y As Double, radius As Double, height As Double, ink As Integer, brightness As Double)
    Dim h As Integer = CreateCylinder(96)
    PositionEntity h, 0, y, 0
    ScaleEntity h, radius * 2, height, radius * 2
    EntityColor h, ink
    If brightness > 0 Then EntityEmissive h, ink, brightness
End Sub

Sub SetStage()
    cam = CreateCamera(39)
    CameraRange cam, 0.04, 90
    WorldClearColor &H121932
    WorldFog &H182440, 5.2, 19
    WorldBloom 0.18, 0.25, 0.93
    Dim lamp As Integer = CreateLight("hemisphere", &H869AC9, 1.28)
    LightColor lamp, &H869AC9, 1.28, &H41234B
    Dim sideLight As Integer = CreateLight("point", &H4B8AFF, 21)
    PositionEntity sideLight, -3, 2, -2
    Dim rim As Integer = CreateLight("point", &HFF995C, 16)
    PositionEntity rim, 3.2, 1.4, 0.2
    Disc -0.46, 1.84, 0.68, &H151931, 0
    Disc -0.154, 1.86, 0.044, &H687FFF, 1.2
    Disc -0.094, 1.78, 0.088, &H242E49, 0
    Disc -0.044, 1.62, 0.017, &HF49445, 1.1
    Disc -0.023, 1.59, 0.044, &H141A2C, 0
    Disc 0.001, 1.32, 0.007, &H5A76AE, 0.74
    Disc 0.007, 1.31, 0.005, &H101930, 0
    For j As Integer = 0 To 71
        Dim a As Double = j * 6.28318530718 / 72
        Dim tick As Integer = CreateCube()
        Dim longTick As Boolean = j Mod 6 = 0
        Dim r As Double = 1.45
        Dim length As Double = 0.05
        If longTick Then length = 0.18
        PositionEntity tick, r * Sin(a), 0.014, r * Cos(a)
        ScaleEntity tick, 0.017, 0.012, length
        RotateEntity tick, 0, j * 5, 0
        EntityEmissive tick, &HEC9947, 0.9
    Next
    ' Slender luminous pillars and distant broken steps give the camera parallax.
    For j As Integer = 0 To 47
        Dim a As Double = j * 6.28318530718 / 48
        Dim r As Double = 7 + j Mod 5
        Dim h As Double = 0.37 + (j * 23 Mod 17) / 11.0
        Dim pillar As Integer = CreateCube()
        PositionEntity pillar, r * Sin(a), h / 2 - 0.83, r * Cos(a)
        ScaleEntity pillar, 0.34, h, 0.34
        RotateEntity pillar, 0, j * 7.5, 0
        EntityColor pillar, &H171E35
        Dim cap As Integer = CreateCube()
        PositionEntity cap, r * Sin(a), h - 0.81, r * Cos(a)
        ScaleEntity cap, 0.34, 0.012, 0.34
        RotateEntity cap, 0, j * 7.5, 0
        EntityEmissive cap, &H4365E0, 0.69
        Dim beacon As Integer = CreateCube()
        PositionEntity beacon, r * Sin(a), h - 0.43, r * Cos(a)
        ScaleEntity beacon, 0.008, 0.69, 0.008
        EntityEmissive beacon, &H4569BB, 0.64
    Next
End Sub

Sub ShowEffect()
    Dim y As Double = 1.15
    Select Case selected
        Case 5, 9, 13, 23
            y = 0.12
        Case 1, 10, 28, 29
            y = 0.77
    End Select
    Dim age As Double = elapsed
    Select Case selected
        Case 4, 7, 9, 13, 23
            age = elapsed - 1.5 * Int(elapsed / 1.5)
    End Select
    Effect3D title, 0, y, 0, 1.12, age, colors(hue), 1.25
    RenderWorld cam
End Sub

Function Shifted(offset As Integer) As Integer
    Return (selected + offset + 29) Mod 30 + 1
End Function

Sub Controls()
    Dim change As Integer
    If KeyHit(KEY_LEFT) Then change = -1
    If KeyHit(KEY_RIGHT) Then change = 1
    If KeyHit(KEY_UP) Then change = 5
    If KeyHit(KEY_DOWN) Then change = -5
    If KeyHit(KEY_C) Then hue = (hue + 1) Mod 5
    If KeyHit(KEY_S) Then slow = Not slow
    If KeyHit(KEY_SPACE) Then frozen = Not frozen
    If KeyHit(KEY_R) Then elapsed = 0
    If KeyHit(KEY_A) Then autoOrbit = Not autoOrbit
    mx = MouseX()
    my = MouseY()
    pointer = MouseDown(1)
    If MouseHit(1) Then
        If my >= 545 And my <= 604 And mx >= 40 And mx < 1040 Then
            change = (mx - 40) \ 200 - 2
            elapsed = 0.12
        ElseIf my > 608 Then
            If mx < 360 Then hue = (hue + 1) Mod 5
            If mx >= 360 And mx < 720 Then frozen = Not frozen
            If mx >= 720 Then autoOrbit = Not autoOrbit
        Else
            autoOrbit = False
            dragging = True
            lastX = mx
            lastY = my
        End If
    End If
    If Not pointer Then dragging = False
    If dragging Then
        azimuth = azimuth + (lastX - mx) * 0.009
        elevation = Min(1.38, Max(-0.02, elevation + (my - lastY) * 0.007))
        lastX = mx
        lastY = my
    End If
    If change <> 0 Then
        selected = Shifted(change)
        elapsed = 0.13
    End If
End Sub

Sub Display()
    SetAlpha 0.96
    Rect 0, 535, 1080, 113, &H080C19
    SetAlpha 1
    Line 0, 535, 1080, 535, &H293858
    TextSize 15
    DrawText 38, 29, "A E T H E R   /   3D", GOLD
    DrawText 938, 29, Right("0" & Str(selected), 2) & "  /  30", TXT
    TextSize 27
    DrawText 38, 80, UCase(title), TXT
    TextSize 14
    DrawText 38, 123, "Effect3D " & Chr(34) & title & Chr(34) & ", 0, 1, 0", MUTE
    DrawText 849, 82, "DRAG    ORBIT", MUTE
    DrawText 849, 108, "S       SLOW MOTION", MUTE
    For j As Integer = 0 To 4
        Dim x As Integer = 40 + j * 200
        Dim ink As Integer = MUTE
        Dim edge As Integer = &H304366
        Dim key As String = EffectName3D(Shifted(j - 2))
        If j = 2 Then
            ink = TXT
            edge = GOLD
        End If
        SetAlpha 0.94
        Rect x, 545, 192, 52, &H0B1122
        SetAlpha 1
        Rect x, 545, 192, 2, edge
        DrawText x + 96 - 4.2 * Len(key), 562, UCase(key), ink
    Next
    DrawText 40, 614, "C    TINT", MUTE
    If frozen Then
        DrawText 478, 614, "SPACE   PLAY", GOLD
    Else
        DrawText 478, 614, "SPACE   PAUSE", MUTE
    End If
    DrawText 894, 614, "A    AUTO ORBIT", MUTE
End Sub

Screen 1080, 648
SetStage
selected = 22
autoOrbit = True
Do
    If KeyHit(KEY_ESCAPE) Then Exit Do
    Controls
    title = EffectName3D(selected)
    dt = Min(0.055, DeltaTime())
    If slow Then dt = dt * 0.2
    If Not frozen Then elapsed = elapsed + dt
    If autoOrbit And Not frozen Then azimuth = azimuth + dt * 0.23
    PositionEntity cam, 6.15 * Sin(azimuth) * Cos(elevation), 1 + 6.15 * Sin(elevation), 6.15 * Cos(azimuth) * Cos(elevation)
    LookAt cam, 0, 1, 0
    ShowEffect
    Display
    Flip
Loop
