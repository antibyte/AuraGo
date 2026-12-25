' Rift Rush | Fly the tidal expressway through 32 energy gates.
' Select a lane with Left / Right or tap the road. Space or the top strip
' converts a full charge to a shield. P pauses and Enter restarts.
Const ICE = &H55EDFF
Const CORAL = &HFF534B
Const GOLD = &HFFD983
Const WHITE = &HF1F8FF
Const MUTED = &HB8C6E8
Const BLACKTOP = &H070D24
Const GAP = 2.55
Const SHIPZ = 1.65
Dim cam, mode, lane, hull, score, passed, power, combo As Integer
Dim rails(4), markers(39), towers(39), tips(39), spine(39), ship(11), blocks(3) As Integer
Dim row(3), redLane(3), blueLane(3) As Integer
Dim zed(3), dx(11), dy(11), dz(11) As Double
Dim px, py, tm, dt, travel, speed, shield, impact, pickup, hitX, bonusX, bank As Double
Dim tap As Boolean

Function Box(w As Double, h As Double, d As Double, ink As Integer, glow As Double) As Integer
    Dim obj As Integer = CreateCube()
    ScaleEntity obj, w, h, d
    EntityColor obj, ink
    If glow > 0 Then EntityEmissive obj, ink, glow
    Return obj
End Function

Sub Part(i As Integer, x As Double, y As Double, z As Double, w As Double, h As Double, d As Double, ink As Integer, glow As Double)
    ship(i) = Box(w, h, d, ink, glow)
    dx(i) = x
    dy(i) = y
    dz(i) = z
End Sub

Sub BuildTrack()
    cam = CreateCamera(53)
    CameraRange cam, 0.06, 110
    WorldClearColor &H0A1029
    WorldFog &H283861, 11, 58
    WorldBloom 0.23, 0.34, 0.87
    Dim light As Integer = CreateLight("hemisphere", &HDAEAFF, 1.5)
    LightColor light, &HDAEAFF, 1.5, &H554188
    Dim fill As Integer = CreateLight("point", &H66B5FF, 54)
    PositionEntity fill, 0, 4, 2
    rails(0) = Box(8.35, 0.3, 74, &H191C38, 0)
    PositionEntity rails(0), 0, -0.15, -28
    For j As Integer = 1 To 4
        Dim col As Integer = &H546CB2
        If j = 1 Or j = 4 Then col = &HB779FF
        rails(j) = Box(0.055, 0.045, 74, col, 0.92)
        PositionEntity rails(j), (j - 2.5) * GAP, 0.02, -28
    Next
    For j As Integer = 0 To 39
        Dim c As Integer = &H4389FF
        If j Mod 3 = 0 Then c = &H9F71FF
        markers(j) = Box(0.13, 0.04, 1.6, ICE, 1.4)
        towers(j) = Box(2.4, 18, 2.72, &H18254A, 0)
        tips(j) = Box(2.44, 0.12, 2.78, c, 1.1)
        spine(j) = Box(0.055, 9.5, 0.075, c, 1.15)
    Next
    For j As Integer = 0 To 3
        blocks(j) = Box(1.02, 1.02, 1.02, &HA82638, 0.68)
    Next
    ' Raised cockpit, swept foils and split nacelles roll around the same pivot.
    Part 0, 0, 0, 0, 0.52, 0.29, 1.55, &H7D93C0, 0.16
    Part 9, 0, 0, 0.78, 0.48, 0.22, 0.06, &H141935, 0
    Part 10, 0, 0, 0.82, 0.34, 0.052, 0.03, &HFF764C, 1.8
    Part 11, 0, 0.15, 0.47, 0.1, 0.02, 0.54, &HFFC552, 0.8
    Part 1, 0, 0.19, -0.17, 0.34, 0.18, 0.74, &H153160, 0.32
    Part 2, 0, 0.26, -0.16, 0.085, 0.06, 0.5, ICE, 1.6
    For j As Integer = 0 To 1
        Dim side As Double = j * 2 - 1
        Part j + 3, 0.47 * side, 0, 0.11, 0.68, 0.085, 0.51, &HAAC5E2, 0.23
        Part j + 5, 0.76 * side, 0.05, 0.26, 0.19, 0.22, 1.15, &H495778, 0.08
        Part j + 7, 0.76 * side, 0.16, 0.44, 0.077, 0.07, 0.84, GOLD, 1.35
    Next
End Sub

Sub Gate(i As Integer, n As Integer)
    row(i) = n
    zed(i) = SHIPZ - 16 * (n + 1 - travel / 16)
    blueLane(i) = (n * 7 + (n \ 3) + 2) Mod 3 - 1
    redLane(i) = (blueLane(i) + 2 + (n Mod 2)) Mod 3 - 1
End Sub

Sub RestartRace()
    lane = 0
    px = 0
    bank = 0
    hull = 4
    power = 3
    travel = 0
    score = 0
    combo = 0
    passed = 0
    shield = 0
    impact = 5
    pickup = 5
    For i As Integer = 0 To 3
        Gate i, i
    Next
    mode = 1
End Sub

Sub CrossGate(i As Integer)
    passed += 1
    If Abs(px - redLane(i) * GAP) < 1.07 Then
        impact = 0
        hitX = redLane(i) * GAP
        If shield > 0 Then
            score += 250
        Else
            hull -= 1
            combo = 0
        End If
    ElseIf Abs(px - blueLane(i) * GAP) < 1.1 Then
        pickup = 0
        bonusX = blueLane(i) * GAP
        combo = Min(5, combo + 1)
        power = Min(3, power + 1)
        score += 100 * combo
    Else
        combo = 0
    End If
    If hull <= 0 Then
        mode = 3
    ElseIf passed >= 32 Then
        mode = 4
    End If
    Gate i, row(i) + 4
End Sub

Sub Fly()
    If KeyHit(KEY_LEFT) Or KeyHit(KEY_A) Then lane = Max(-1, lane - 1)
    If KeyHit(KEY_RIGHT) Or KeyHit(KEY_D) Then lane = Min(1, lane + 1)
    If tap And MouseY() >= 95 Then lane = CInt(Min(1, Max(-1, Int(MouseX() / 320) - 1)))
    If (KeyHit(KEY_SPACE) Or (tap And MouseY() < 95)) And power = 3 And shield <= 0 Then
        shield = 3.2
        power = 0
    End If
    speed = 10.8 + passed * 0.26
    travel += dt * speed
    shield -= dt
    impact += dt
    pickup += dt
    Dim turn As Double = lane * GAP - px
    bank += (turn * -0.25 - bank) * Min(1, dt * 13)
    px += turn * Min(1, dt * 11)
    For i As Integer = 0 To 3
        zed(i) += dt * speed
        If zed(i) >= SHIPZ And row(i) < 32 Then CrossGate i
    Next
End Sub

Sub Expressway()
    Dim rush As Double = travel
    If mode = 0 Then rush = tm * 8
    For j As Integer = 0 To 39
        Dim side As Integer = (j Mod 2) * 2 - 1
        Dim z As Double = (j \ 2) * 3.6 + rush
        z = z - Int(z / 72) * 72 - 64
        Dim height As Double = 0.6 + (j * 17 Mod 11) * 0.7
        Dim x As Double = side * (6.2 + (j * 31 Mod 6))
        PositionEntity markers(j), side * 4.02, 0.03, z
        PositionEntity towers(j), x, height - 9, z
        PositionEntity tips(j), x, height, z
        PositionEntity spine(j), x - side * 0.96, height - 4.75, z + 1.37
    Next
    Effect3D "northernlights", 0, 10, -31, 16, tm, &H4DD5FF, 0.47, 0.29, 0, 0.58
    Effect3D "wormhole", 0, 4.8, -39, 8.8, tm, &H9B78FC, 0.7
    For i As Integer = 0 To 3
        Dim x As Double = redLane(i) * GAP
        Dim z As Double = zed(i)
        If row(i) >= 32 Then z = -95
        PositionEntity blocks(i), x, 0.93, z
        RotateEntity blocks(i), tm * 64, tm * 37, 45
        If z > -43 Then
            Effect3D "reactor", x, 0.95, z, 0.96, tm, CORAL, 0.55
            Effect3D "fire", x, 1.4, z, 0.59, tm, CORAL, 0.45
            Effect3D "portal", blueLane(i) * GAP, 0.99, z, 0.98, tm, ICE, 0.42
            Effect3D "sparkles", blueLane(i) * GAP, 0.93, z, 0.75, tm, ICE, 0.66
        End If
    Next
End Sub

Sub Glider()
    py = 0.78 + 0.052 * Sin(tm * 5.3)
    For j As Integer = 0 To 11
        Dim x As Double = px + dx(j) * Cos(bank) - dy(j) * Sin(bank)
        Dim y As Double = py + dx(j) * Sin(bank) + dy(j) * Cos(bank)
        PositionEntity ship(j), x, y, SHIPZ + dz(j)
        Dim yaw As Double = 0
        If j = 3 Or j = 4 Then yaw = 34 * (j * 2 - 7)
        RotateEntity ship(j), 0, yaw, bank * 57.3
        If j = 5 Or j = 6 Then Effect3D "thruster", x, y - 0.1, SHIPZ + 0.95, 0.34, tm, ICE, 0.72
    Next
    If shield > 0 Then Effect3D "forcefield", px, py, SHIPZ, 1.14, tm, GOLD, 0.6
    If impact < 0.8 Then
        Effect3D "explosion", hitX, 1, SHIPZ, 1.55, impact, CORAL, 1.3, 1.72
        Effect3D "shockwave", hitX, 0.12, SHIPZ, 2.3, impact, GOLD, 0.7, 1.8
    End If
    If pickup < 0.96 Then
        Effect3D "crystalburst", bonusX, 0.3, SHIPZ, 1.22, pickup, ICE, 0.9, 1.54
        Effect3D "healing", px, py, SHIPZ, 1.12, pickup, ICE, 0.65, 1.3, 0, 1 - pickup
    End If
    If mode = 4 Then Effect3D "fireworks", 0, 3, -6, 5
    PositionEntity cam, px * 0.38, 3.85, 7.9
    LookAt cam, px * 0.27, 0.7, -7.4
    RenderWorld cam
End Sub

Sub Caption(y As Integer, msg As String, sz As Integer, ink As Integer)
    TextSize sz
    DrawText 480 - Len(msg) * sz * 0.3, y, msg, ink
End Sub

Sub DrawHUD()
    SetAlpha 0.83
    Rect 0, 0, 960, 72, BLACKTOP
    SetAlpha 1
    TextSize 14
    DrawText 26, 15, "HULL", MUTED
    DrawText 222, 15, "SHIELD  /  SPACE", MUTED
    DrawText 500, 15, "GATES", MUTED
    DrawText 766, 15, "SCORE    x" & Str(combo), MUTED
    For j As Integer = 0 To 3
        Dim c As Integer = &H343F5D
        If hull > j Then c = CORAL
        Rect 26 + j * 33, 41, 28, 8, c
    Next
    For j As Integer = 0 To 2
        Dim c As Integer = &H343F5D
        If power > j Then c = ICE
        Rect 222 + j * 45, 41, 40, 8, c
    Next
    If shield > 0 Then Rect 222, 40, 130 * shield / 3.2, 10, GOLD
    TextSize 21
    DrawText 500, 34, Str(passed) & " / 32", WHITE
    DrawText 766, 34, Str(score), WHITE
    SetAlpha 0.75
    Rect 0, 491, 960, 49, BLACKTOP
    SetAlpha 1
    If mode = 1 Then
        Caption 506, "LEFT / RIGHT    CHANGE LANE        P    PAUSE", 14, WHITE
        Return
    End If
    SetAlpha 0.81
    Rect 193, 128, 574, 164, BLACKTOP
    SetAlpha 1
    Dim title As String = "RIFT RUSH"
    If mode = 2 Then title = "PAUSED"
    If mode = 3 Then title = "HULL BREACH"
    If mode = 4 Then title = "RIFT CLEARED"
    Caption 145, title, 46, WHITE
    Caption 210, "CATCH CYAN GATES    /    AVOID RED CORES", 17, ICE
    Caption 251, "CLICK  /  ENTER", 17, GOLD
    Caption 500, "TAP A LANE OR USE ARROWS    /    SPACE FOR SHIELD", 15, WHITE
End Sub

Screen 960, 540
BuildTrack
RestartRace
mode = 0
Do
    If KeyHit(KEY_ESCAPE) Then Exit Do
    dt = Min(0.06, DeltaTime())
    tap = MouseHit(1)
    If mode <> 1 And (KeyHit(KEY_ENTER) Or tap) Then
        If mode <> 2 Then RestartRace
        mode = 1
        tap = False
    ElseIf KeyHit(KEY_P) Then
        If mode = 1 Or mode = 2 Then mode = 3 - mode
    End If
    If mode <> 2 Then tm += dt
    If mode = 1 Then Fly
    Expressway
    Glider
    DrawHUD
    Flip
Loop
