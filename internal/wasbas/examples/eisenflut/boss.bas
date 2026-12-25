' EISENFLUT - boss.bas: the colossus, a walking factory as high as a tower block: its model, its three phases
' (knee generators, the core behind the chest gates, rage) and its fall.
Import state
Import maths
Import kit
Import terrain
Import fx
Import sfx
Import swarm
Import legs
Import wmodels
Const ARM = &H2A2B31
Const GUN = &H474B55
Const STEEL = &H8A8E98
Const DARK = &H141417
Const RUST = &H5E2418
Const HAZ = &HC98A1E
Const CORE_HP = 2400.0
Const KNEE_HP = 700.0
Dim knee(3), coreHp, at, open, beamT, dieT, ax, az, bx, bz, burn As Double : Dim tgK(3), tgC, tgB(2), mode, shot, joint As Integer

Sub Windows(x As Double, y As Double, z0 As Double, z1 As Double, dx As Double)
    Dim z As Double
    For z = z0 To z1 Step 1.5
        If Hash2(CInt(z * 7), CInt(y * 3 + x), 5) > 0.22 Then WmL G_AMBER, x, y, z, 0.3, 0.85, 0.7
        WmB x + dx, y + 0.65, z, 0.5, 0.16, 1.0, GUN, 0
    Next
End Sub

' A tower storey: block, rows of windows on three sides, a walkway with railing around its foot.
Sub Storey(y As Double, w As Double, h As Double, d As Double, z As Double)
    Dim s, i As Integer : Dim wy As Double : WmB 0, y + h / 2, z, w, h, d, ARM, 0.5, 0.93 : WmB 0, y + 0.15, z, w + 2.6, 0.45, d + 2.6, GUN, 0.12
    For s = -1 To 1 Step 2
        WmRail s * (w / 2 + 1.2), z - d / 2 - 1.2, s * (w / 2 + 1.2), z + d / 2 + 1.2, y + 0.35
        For wy = y + 1.8 To y + h - 0.8 Step 1.9 : Windows s * (w * 0.485 + 0.04), wy, z - d / 2 + 1.2, z + d / 2 - 1.0, s * 0.1 : Next
        For i = 0 To CInt(w / 1.6) - 1 : WmL G_AMBER, -w / 2 + 1.0 + i * 1.6, y + h * 0.62, z - d * 0.485 - 0.03, 0.75, If((i + CInt(y)) Mod 4 = 0, 0.2, 0.8), 0.2 : Next
        WmB s * w * 0.48, y + h / 2, z - d * 0.48, 0.55, h, 0.55, STEEL, 0.1
    Next
    WmRail -w / 2 - 1.2, z - d / 2 - 1.2, w / 2 + 1.2, z - d / 2 - 1.2, y + 0.35
End Sub

Sub Crane(s As Integer)
    Dim i As Integer : Dim x As Double
    For i = 0 To 1 : WmT s * 9, 7, -3 + i * 1.6, s * 9, 18, -3 + i * 1.6, 0.22, 0.22, HAZ, 4 : Next
    For i = 0 To 6 : WmT s * 9, 7 + i * 1.6, -3, s * 9, 8.6 + i * 1.6, -1.4, 0.1, 0.1, HAZ, 4 : Next
    For i = 0 To 9 : x = s * (9 + i * 1.5) : WmT x, 18, -2.2, x + s * 1.5, 16.7, -2.2, 0.11, 0.11, HAZ, 4 : WmT x, 16.7, -2.2, x, 18, -2.2, 0.11, 0.11, HAZ, 4 : Next
    WmT s * 7, 18.2, -2.2, s * 24.5, 18.2, -2.2, 0.28, 0.28, HAZ, 4 : WmT s * 7, 16.6, -2.2, s * 24.5, 16.6, -2.2, 0.22, 0.22, HAZ, 4 : WmB s * 7, 17.4, -2.2, 2.6, 2.2, 2.4, GUN, 0.4
    WmT s * 23.5, 16.6, -2.2, s * 23.5, 9, -2.2, 0.08, 0.08, STEEL, 4 : WmB s * 23.5, 8.4, -2.2, 1.6, 1.0, 1.6, RUST, 0.3 : WmL G_RED, s * 24.6, 18.8, -2.2, 0.35, 0.35, 0.35 : WmL G_ORANGE, s * 23.5, 7.7, -2.2, 0.8, 0.3, 0.8
End Sub

Sub Model()
    Dim s, i, j As Integer : Dim x, y, z As Double : WmStart : WmShell 17, -9.5, -3.5, -10, 10, 2, DARK : WmShell 24, -5.5, 6.5, -12, 12.5, 1.6, ARM : WmB 0, 6.7, 0.5, 19, 0.7, 23, GUN, 0.25
    For s = -1 To 1 Step 2
        For i = -1 To 1 Step 2 : WmB s * 10.6, -2.8, i * 9, 4.4, 8.5, 8, GUN, 1.2, 0.8 : WmB s * 12.2, 1.6, i * 9, 2.4, 1.0, 6.4, HAZ, 0.3 : WmHub s * 11, -4, i * 9, 4.5, 3.4 : Next
        WmRail s * 9.4, -10.8, s * 9.4, 12, 7.05
        ' the flank: armour belts, ribs, two rows of windows, gun ports, pipes, ladders, a factory door
        For i = 0 To 8 : WmB s * 12.0, 0.6, -9.6 + i * 2.4, 0.8, 8.2, 0.55, GUN, 0.2 : Next
        WmB s * 12.1, 4.9, 0, 0.9, 1.1, 21, RUST, 0.25 : WmB s * 12.1, -3.7, 0, 0.9, 0.9, 21, GUN, 0.25 : Windows s * 11.95, 3.3, -10, 10, s * 0.2 : Windows s * 12.05, 1.7, -4, 4, s * 0.2
        For i = 0 To 3
            z = -6.9 + i * 4.6 : WmB s * 12.2, -1.4, z, 1.0, 2.4, 2.6, DARK, 0.3 : WmT s * 12.2, -1.4, z, s * 15.4, -1.4, z, 0.65, 0.55, GUN, 10 : WmT s * 14.8, -1.4, z, s * 15.6, -1.4, z, 0.8, 0.8, DARK, 10
            WmL G_ORANGE, s * 12.72, -0.05, z, 0.1, 0.25, 1.8
        Next
        WmT s * 12.4, -5, -11, s * 12.4, -5, 11, 0.5, 0.5, RUST, 8 : WmT s * 12.4, -6.1, -11, s * 12.4, -6.1, 11, 0.28, 0.28, STEEL, 6 : WmLadder s * 12.6, -5, 6.8, -2.3, 0, 0.45 : WmLadder s * 12.6, -5, 6.8, 6.9, 0, 0.45
        For i = 0 To 12 : WmL If(i Mod 3 = 0, G_RED, G_AMBER), s * 8.7, -6.3, -9 + i * 1.5, 0.15, 0.25, 0.7 : Next
        ' searchlights and deck clutter
        WmB s * 8.6, 8.3, -11, 2.4, 2.0, 1.6, GUN, 0.45 : WmR G_WHITE, s * 8.6, 8.3, -11.7, s * 8.6, 8.3, -12.0, 0.75, 0.65
        For i = 0 To 6
            x = s * (5.5 + Hash2(i, s, 1) * 2.8) : z = -9 + i * 3.1 : WmB x, 7.6, z, 1.2 + Hash2(i, s, 2), 1.0 + Hash2(i, s, 3) * 1.4, 1.6, If(i Mod 3 = 0, RUST, GUN), 0.2
            WmT x, 7.3, z, x - s * 1.8, 7.3, z + 2.2, 0.18, 0.18, STEEL, 6
        Next
        Crane s
        ' chimneys
        For i = 0 To 1
            x = s * (4.2 + i * 3.6) : y = 20 - i * 3.5 : WmT x, 6.5, 10.5, x, y, 11.2, 1.55, 1.2, GUN, 14
            For j = 1 To 3 : WmT x, 6.5 + j * (y - 6.5) / 4, 10.5 + j * 0.17, x, 7.0 + j * (y - 6.5) / 4, 10.53 + j * 0.17, 1.75 - j * 0.09, 1.75 - j * 0.09, DARK, 14 : Next
            WmT x, y - 0.3, 11.2, x, y + 0.8, 11.25, 1.45, 1.5, DARK, 14 : WmR G_ORANGE, x, y + 0.6, 11.25, x, y + 0.9, 11.27, 1.05, 0.9, 12 : WmL G_RED, x, y - 1.5, 9.8, 0.4, 0.4, 0.2
        Next
    Next
    ' the belly: rows of hazard lamps and hanging hoses
    For s = -1 To 1 Step 2
        For i = -5 To 5 : WmL G_RED, s * 4.5, -9.6, i * 1.6, 0.35, 0.18, 0.35 : Next
        For i = -1 To 1 : WmCable s * 8.5, -6, i * 6 - 3, s * 8.5, -6, i * 6 + 3, 3.2, 0.34 : Next
    Next
    Storey 7, 10, 7, 9, 3.5 : Storey 14, 7.6, 5.5, 7, 4 : Storey 19.5, 5.2, 4.2, 5, 4.5 : WmT 0, 23.7, 4.5, 0, 33, 4.5, 0.35, 0.08, STEEL, 6
    For i = 0 To 4 : y = 25 + i * 1.7 : WmT -1.8 + i * 0.3, y, 4.5, 1.8 - i * 0.3, y, 4.5, 0.07, 0.07, STEEL, 4 : Next
    WmL G_RED, 0, 33.2, 4.5, 0.6, 0.6, 0.6 : KitP 0, 0 : KitP 2.6, 0.7 : KitP 2.8, 1.0 : KitLathe wmC, 2.6, 24.2, 6, 12, STEEL : WmT -2, 23.7, 3, -2.4, 28.5, 3, 0.15, 0.04, STEEL, 5 : WmL G_AMBER, -2.4, 28.7, 3, 0.35, 0.35, 0.35
    ' the chest: a dark recess in a heavy frame
    WmB 0, -0.3, -12.3, 10.6, 9.8, 1.0, DARK, 0
    For s = -1 To 1 Step 2
        WmB s * 6.4, -0.3, -13.2, 2.2, 11.6, 2.4, GUN, 0.6 : WmB 0, -0.3 + s * 5.6, -13.2, 10.8, 1.8, 2.4, GUN, 0.5
        For i = -3 To 3 : WmL G_RED, s * 6.4, -0.3 + i * 1.45, -14.45, 0.35, 0.7, 0.12 : WmB i * 1.5, -0.3 + s * 5.6, -14.45, 0.8, 0.5, 0.2, HAZ, 0 : Next
        WmPiston s * 9.5, -3.5, -11.5, s * 7.2, 3.5, -13.4, 0.65
    Next
    WmKeep 4, 0
    ' the command head
    WmStart : WmShell 8, -1.8, 2.6, -4.2, 1.5, 1.1, GUN : WmP 0, 2.7, -2.6, -10, 0, 0, 7.4, 0.9, 4.4, ARM, 0.35, 0.75 : WmB 0, 0.45, -4.3, 6.0, 1.6, 0.4, DARK, 0.1
    WmR G_RED, -1.9, 0.45, -4.62, 1.9, 0.45, -4.62, 0.42, 0.42 : WmR G_WHITE, -0.45, 0.45, -4.95, 0.45, 0.45, -4.95, 0.3, 0.3
    For s = -1 To 1 Step 2
        WmB s * 4.6, 0.2, -1.4, 1.6, 2.8, 4.0, ARM, 0.5 : WmT s * 4.6, 1.2, -2.5, s * 4.6, 1.2, -6.2, 0.42, 0.32, GUN, 8 : WmT s * 3.2, 3.0, 0, s * 4.8, 7.5, 1.5, 0.18, 0.04, STEEL, 5
        WmL G_AMBER, s * 3.0, -1.0, -4.3, 0.9, 0.3, 0.15
        For i = 0 To 3 : WmB s * (0.6 + i * 0.75), -1.55, -4.0, 0.4, 0.9, 0.6, STEEL, 0.1, 0.5 : Next
    Next
    WmKeep 4, 2 : WmLimbs 4, 20, 27, 5.2, 3.0
    ' the two chest gates
    For s = -1 To 1 Step 2
        WmStart : WmB s * 2.55, 0, 0, 5.0, 9.4, 1.0, ARM, 0.3 : WmB s * 2.7, 0, -0.55, 3.6, 7.6, 0.5, GUN, 0.3
        For i = -3 To 3 : WmP s * 1.0, i * 1.2, -0.85, 0, 0, s * 35, 1.5, 0.38, 0.2, HAZ, 0 : WmB s * 4.6, i * 1.3, -0.85, 0.4, 0.4, 0.3, STEEL, 0 : Next
        WmL G_ORANGE, s * 0.12, 0, -0.55, 0.14, 8.6, 0.12 : WmKeep 4, If(s < 0, 7, 9)
    Next
    ' the core and the knee generators: a glowing drum in a cage
    For j = 0 To 1
        x = If(j = 0, 3.2, 3.6) : WmStart
        If j = 0 Then
            WmR G_ORANGE, 0, 0, 0.4, 0, 0, -1.4, x, x * 0.6, 16 : WmR G_WHITE, 0, 0, -1.3, 0, 0, -1.9, x * 0.45, x * 0.2, 14
        Else
            WmR G_ORANGE, -x * 1.05, 0, 0, x * 1.05, 0, 0, x * 0.72, x * 0.72, 14
        End If
        For i = 0 To 7
            y = SinR(i * PI / 4) * x * If(j = 0, 1.08, 0.92) : z = CosR(i * PI / 4) * x * If(j = 0, 1.08, 0.92)
            If j = 0 Then
                WmT z, y, 0.2, z * 0.45, y * 0.45, -2.2, 0.22, 0.16, DARK, 5
            Else
                WmB 0, y, z, x * 1.7, 0.55, 0.55, GUN, 0.12
            End If
        Next
        If j = 1 Then
            For s = -1 To 1 Step 2 : WmT s * x * 0.95, 0, 0, s * x * 1.3, 0, 0, x, x * 0.7, ARM, 12 : Next
        End If
        WmKeep 4, If(j = 0, 11, 13)
    Next
End Sub

Public Sub BossInit()
    If Not WmBuilt(4) Then Model
End Sub

Public Sub BossFree()
    Dim i As Integer
    For i = 0 To 3 : TargetFree tgK(i) : Next
    For i = 0 To 2 : TargetFree tgB(i) : Next
    TargetFree tgC : tgC = -1
End Sub

Public Sub BossSpawn(w As Integer)
    Dim i As Integer : BossInit
    For i = 0 To 3
        lgPart(w, i) = WmPart(4, i) : lgEnt(w, i, 0) = WmPart(4, 4) : lgEnt(w, i, 1) = WmPart(4, 5) : lgEnt(w, i, 2) = WmPart(4, 6) : lgPart(w, 4 + i) = WmPart(4, 13) : lgPart(w, 8 + i) = WmPart(4, 14)
        knee(i) = KNEE_HP : tgK(i) = TargetNew(T_WEAK)
    Next
    For i = 0 To 2 : tgB(i) = TargetNew(T_ARMOR) : Next
    lgPart(w, 12) = WmPart(4, 7) : lgPart(w, 13) = WmPart(4, 9) : lgPart(w, 14) = WmPart(4, 11) : lgPart(w, 15) = WmPart(4, 12) : lgPart(w, 16) = WmPart(4, 8) : lgPart(w, 17) = WmPart(4, 10)
    coreHp = CORE_HP : tgC = -1 : lgFire(w) = 1 : mode = 0 : at = 6 : open = 0 : dieT = 0 : burn = 0 : joint = 0 : lgHp(w) = CORE_HP + 4 * KNEE_HP : lgHpMax(w) = lgHp(w)
    bossOn = True : bossKind = W_COLOSSUS : bossHp = 1 : Sfx X_ROAR, lgX(w), lgY(w), lgZ(w), 2
End Sub

Sub Hurt(w As Integer)
    Dim i As Integer : Dim d As Double
    For i = 0 To 2 : TargetHurt tgB(i) : Next
    For i = 0 To 3
        d = TargetHurt(tgK(i))
        If d <= 0 Then Continue For
        knee(i) -= d : Spark lgKX(w, i), lgKY(w, i), lgKZ(w, i), 14, G_ORANGE
        If knee(i) <= 0 Then
            knee(i) = 0 : TargetFree tgK(i) : tgK(i) = -1 : lgLeg(w, i) = 1 : Boom lgKX(w, i), lgKY(w, i), lgKZ(w, i), 16 : HideEntity lgPart(w, 8 + i) : lgShock(w) = 5.5 : mode = 0 : at = 4
            lgLean(w) = If(i < 2, -14.0, 11.0) : lgLeanR(w) = If(i Mod 2 = 0, 10.0, -10.0) : Sfx X_ROAR, lgX(w), lgY(w), lgZ(w), 2 : LegsKick w, -5, If(i < 2, -8.0, 8.0)
        End If
    Next
    d = TargetHurt(tgC)
    If d > 0 Then coreHp -= d : LegsW w, 0, -0.3, -14 : Spark lgPX, lgPY, lgPZ, 16, G_AMBER : Flash lgPX, lgPY, lgPZ, G_ORANGE, 500
    bossHp = Max(0.0, (knee(0) + knee(1) + knee(2) + knee(3) + coreHp) / (4 * KNEE_HP + CORE_HP))
    If lgFire(w) = 1 AndAlso knee(0) + knee(1) + knee(2) + knee(3) <= 0 Then lgFire(w) = 2 : at = 7 : mode = 0
    If lgFire(w) = 2 AndAlso coreHp < CORE_HP * 0.5 Then
        lgFire(w) = 3 : LegsW w, 0, -0.3, -13.5 : Boom lgPX, lgPY, lgPZ, 18 : HideEntity lgPart(w, 12) : HideEntity lgPart(w, 13) : HideEntity lgPart(w, 16) : HideEntity lgPart(w, 17)
        Sfx X_ROAR, lgPX, lgPY, lgPZ, 2.5 : slowT = 1.2
    End If
    lgHp(w) = coreHp + knee(0) + knee(1) + knee(2) + knee(3)
End Sub

' The main beam: the gates open, the core charges for 2.5 s while a thin line shows the cut, then it cuts.
Sub MainBeam(w As Integer)
    LegsW w, 0, -0.3, -14.2 : Dim x As Double = lgPX : Dim y As Double = lgPY : Dim z As Double = lgPZ : Dim s, gx, gz, gy As Double : beamT += dt
    If beamT < 2.5 Then
        If beamT - dt <= 0 Then
            Dim dx As Double = plX - x : Dim dz As Double = plZ - z : Dim l As Double = 30 / Max(1.0, Sqr(dx * dx + dz * dz)) : ax = plX + dz * l - dx * l * 0.4 : az = plZ - dx * l - dz * l * 0.4
            bx = plX - dz * l + dx * l * 0.4 : bz = plZ + dx * l + dz * l * 0.4 : SfxUi X_ALARM
        End If
        If (beamT * 3) - Int(beamT * 3) < dt * 3 Then Sfx X_BEAM, x, y, z, 1.5
        For s = 0 To 1 Step 0.05
            gx = Mix(ax, bx, s) : gz = Mix(az, bz, s) : Beam gx, HeightAt(gx, gz) + 0.5, gz, Mix(ax, bx, s + 0.03), HeightAt(Mix(ax, bx, s + 0.03), Mix(az, bz, s + 0.03)) + 0.5, Mix(az, bz, s + 0.03), 0.6, G_RED
        Next
        Beam x, y, z, ax, HeightAt(ax, az), az, 0.12 + beamT * 0.1, G_RED : Spark x + RnR(-3, 3), y + RnR(-3, 3), z - 1, 3, G_AMBER : Flash x, y, z, G_ORANGE, 300 + beamT * 600
    ElseIf beamT < 6.5 Then
        s = (beamT - 2.5) / 4 : gx = Mix(ax, bx, s) : gz = Mix(az, bz, s) : gy = HeightAt(gx, gz) : Beam x, y, z, gx, gy, gz, 4.5 + SinR(beamT * 40), G_ORANGE
        Beam x, y, z - 0.3, gx, gy + 0.3, gz, 1.0, G_WHITE : Flash gx, gy + 3, gz, G_ORANGE, 1100 : Flash x, y, z, G_AMBER, 900 : Spark gx, gy + 1, gz, 10, G_ORANGE : burn -= dt
        If burn <= 0 Then burn = 0.16 : Crater gx, gz, 4.5, 1.8 : Boom gx, gy + 1, gz, 5
        shake = Max(shake, 0.25)
        If Dist3(gx - plX, 0, gz - plZ) < 6 Then HurtPlayer 55 * dt, x, z
    Else
        mode = 0 : at = If(lgFire(w) = 3, 3.0, 5.0)
    End If
End Sub

Sub Broadside(w As Integer)
    beamT += dt : Dim s As Integer = If(plX * CosR(lgYaw(w) * D2R) - plZ * SinR(lgYaw(w) * D2R) > lgX(w) * CosR(lgYaw(w) * D2R) - lgZ(w) * SinR(lgYaw(w) * D2R), 1, -1)
    If beamT < 1.4 Then
        LegsW w, s * 15.6, -1.4, RnR(-7, 7) : Flash lgPX, lgPY, lgPZ, G_ORANGE, 500 : Spark lgPX, lgPY, lgPZ, 2, G_AMBER
    ElseIf beamT > 1.4 + shot * 0.22 Then
        LegsW w, s * 15.8, -1.4, -6.9 + (shot Mod 4) * 4.6 : LegsFire 1, lgPX, lgPY, lgPZ, 48, 9, 6 : Sfx X_PLASMA, lgPX, lgPY, lgPZ, 1
        If shot Mod 3 = 0 Then LegsW w, If(shot Mod 2 = 0, 6, -6), 21, 11 : LegsFire 2, lgPX, lgPY, lgPZ, 34, 16, 12
        LegsKick w, 0.1, 0.3 : shot += 1
        If shot > 11 Then mode = 0 : at = 6
    End If
End Sub

Public Sub BossStep(w As Integer)
    Hurt w : Dim dx As Double = plX - lgX(w) : Dim dz As Double = plZ - lgZ(w)
    If lgGX(w) < 9000 AndAlso dx * dx + dz * dz > 8100 Then dx = lgGX(w) - lgX(w) : dz = lgGZ(w) - lgZ(w)
    Dim d As Double = Max(1.0, Sqr(dx * dx + dz * dz)) : Dim v As Double = If(lgFire(w) = 3, 4.2, 2.6)
    If d < 70 OrElse mode = 2 OrElse lgShock(w) > 0 Then v = 0
    LegsDrive w, dx / d * v, dz / d * v, If(mode = 2, lgYaw(w), YawTo(dx, dz)), If(lgShock(w) > 0, 0.0, 7.0), 0.8 : lgCrouch(w) = Ease(lgCrouch(w), If(lgShock(w) > 0, 1.15, 0.0), 2.6)
    If lgShock(w) > 0 Then
        lgShock(w) -= dt
        If lgShock(w) <= 0 Then lgLean(w) = 0 : lgLeanR(w) = 0
    Else
        at -= dt
        Select Case mode
            Case 0
                If at <= 0 Then mode = If(lgFire(w) = 1 OrElse Rn() < 0.3, 1, 2) : beamT = 0 : shot = 0 : burn = 0 : Sfx X_ROAR, lgX(w), lgY(w), lgZ(w), 1.4
            Case 1: Broadside w
            Case Else: MainBeam w
        End Select
    End If
    open = Clamp(open + If((mode = 2 AndAlso lgFire(w) = 2) OrElse lgFire(w) = 3, dt, -dt) * 0.8, 0, 1)
    If lgFire(w) = 3 Then
        ' rage: swarms pour from its back and its crane hooks throw fire
        burn -= dt * 0.2
        If Int(gt / 5) <> Int((gt - dt) / 5) Then LegsW w, 0, 10, 13 : SwarmSpawn If(tiny, 4, 90), lgPX, lgPY, lgPZ : Flash lgPX, lgPY, lgPZ, G_RED, 1500
        Dim i As Integer
        For i = -1 To 1 Step 2
            LegsW w, i * 23.5, 7.5, -2.2 : Puff lgPX, lgPY - RnR(0, 3), lgPZ, 2.2, 0.8, 0.1 : Spark lgPX, lgPY, lgPZ, 4, G_ORANGE
            If Int(gt / 2.4 + i * 0.25) <> Int((gt - dt) / 2.4 + i * 0.25) Then LegsFire 3, lgPX, lgPY, lgPZ, 26, 8, 4
        Next
    End If
    Dim f As Integer
    For f = 0 To 3
        If (lgLand(w) And (1 << f)) <> 0 Then
            Ring lgFX(w, f), lgFY(w, f) + 1, lgFZ(w, f), 30, 0.8, G_AMBER
            If Dist3(lgFX(w, f) - plX, 0, lgFZ(w, f) - plZ) < 24 Then HurtPlayer 30, lgFX(w, f), lgFZ(w, f)
        End If
    Next
End Sub

' BossDraw hangs head, gates, core and generators on the body and keeps the hit spheres where they are.
Public Sub BossDraw(w As Integer)
    Dim i As Integer : LegsPlace w, lgPart(w, 0), 0, 0, 0 : LegsPlace w, lgPart(w, 1), 0, 0, 0 : LegsPlace w, lgPart(w, 2), 0, 8.6, -11 : LegsPlace w, lgPart(w, 3), 0, 8.6, -11 : Dim o As Double = open * open * (3 - 2 * open)
    For i = 0 To 1 : LegsPlace w, lgPart(w, 12 + i), (i * 2 - 1) * o * 4.8, -0.3, -14.9 : LegsPlace w, lgPart(w, 16 + i), (i * 2 - 1) * o * 4.8, -0.3, -14.9 : Next
    LegsPlace w, lgPart(w, 14), 0, -0.3, -12.5 : LegsPlace w, lgPart(w, 15), 0, -0.3, -12.5 : Dim glow As Double = 1.2 + open * 2 + If(mode = 2, Min(6.0, beamT * 2.4), 0.0)
    EntityEmissive lgPart(w, 15), RGB(255, 255, 255), glow * (1 + 0.15 * SinR(gt * 9))
    For i = 0 To 3
        LegsW w, (i Mod 2) * 2 - 1, 0, 0 : Dim yaw As Double = lgYaw(w) : PositionEntity lgPart(w, 4 + i), lgKX(w, i), lgKY(w, i), lgKZ(w, i) : RotateEntity lgPart(w, 4 + i), 0, yaw, 0
        PositionEntity lgPart(w, 8 + i), lgKX(w, i), lgKY(w, i), lgKZ(w, i) : RotateEntity lgPart(w, 8 + i), 0, yaw, 0 : TargetAt tgK(i), lgKX(w, i), lgKY(w, i), lgKZ(w, i), 5.0
        If knee(i) <= 0 AndAlso Rn() < dt * 9 Then Puff lgKX(w, i), lgKY(w, i), lgKZ(w, i), 3, 2.5, 0.08
    Next
    For i = 0 To 2 : LegsW w, 0, 0, (i - 0.6) * 9 : TargetAt tgB(i), lgPX, lgPY, lgPZ, 10 : Next
    If lgFire(w) > 1 AndAlso dieT = 0 AndAlso open > 0.7 Then
        If tgC < 0 Then tgC = TargetNew(T_WEAK)
        LegsW w, 0, -0.3, -15 : TargetAt tgC, lgPX, lgPY, lgPZ, 4.2
    Else
        TargetFree tgC : tgC = -1
    End If
    If Rn() < dt * 14 Then i = CInt(Int(Rn() * 2)) * 2 - 1 : LegsW w, i * 4.2, 21, 11.3 : Puff lgPX, lgPY, lgPZ, 1.6, 3.0, 0.12
End Sub

' BossDie plays the eight seconds of the fall and returns True when the wreck lies still.
Public Function BossDie(w As Integer) As Boolean
    Dim i As Integer : Dim t As Double = dieT
    If t = 0 Then
        For i = 0 To 3 : TargetFree tgK(i) : Next
        For i = 0 To 2 : TargetFree tgB(i) : Next
        TargetFree tgC : tgC = -1 : lgShock(w) = 99 : lgLeanR(w) = 0 : Sfx X_ROAR, lgX(w), lgY(w), lgZ(w), 3
    End If
    dieT += dt : LegsDrive w, 0, 0, lgYaw(w), 0, 2
    If joint < 4 AndAlso dieT > 0.3 + joint * 0.75 Then
        i = If(joint = 0, 0, If(joint = 1, 1, If(joint = 2, 3, 2))) : lgLeg(w, i) = 2 : Boom lgKX(w, i), lgKY(w, i), lgKZ(w, i), 15 : LegsKick w, -3, If(i < 2, -5.0, 3.0) : joint += 1
    End If
    lgCrouch(w) = Smooth(1.5, 5.8, dieT) * 1.45 + Smooth(0, 3, dieT) * 0.25 : lgLean(w) = -Smooth(3.8, 6.4, dieT) * 27
    If dieT < 6.4 AndAlso Int(dieT * 6) <> Int(t * 6) Then LegsW w, RnR(-13, 13), RnR(-5, 12), RnR(-13, 13) : Boom lgPX, lgPY, lgPZ, RnR(4, 10)
    If t < 6.5 AndAlso dieT >= 6.5 Then
        LegsW w, 0, 0, -10 : Boom lgPX, lgPY, lgPZ, 45 : Ring lgPX, HeightAt(lgPX, lgPZ) + 2, lgPZ, 110, 2.2, G_AMBER
        For i = 0 To 39
            Dim a As Double = i * PI / 20 : Dim x As Double = lgX(w) + CosR(a) * RnR(20, 34) : Dim z As Double = lgZ(w) + SinR(a) * RnR(20, 34) : Puff x, HeightAt(x, z) + 4, z, RnR(8, 14), 5, 0.6, RGB(188, 150, 112)
        Next
        Crater lgPX, lgPZ, 16, 4 : shake = 1.4 : slowT = 2.5 : LegsKick w, -6, -6
    End If
    If dieT > 6.6 AndAlso Rn() < dt * 8 Then LegsW w, RnR(-10, 10), RnR(0, 9), RnR(-10, 10) : Puff lgPX, lgPY, lgPZ, 4, 4, 0.07 : Spark lgPX, lgPY, lgPZ, 6, G_ORANGE
    EntityEmissive lgPart(w, 3), RGB(255, 255, 255), Max(0.0, 3.2 - dieT * 0.5) * If(Hash2(CInt(dieT * 14), 1, 3) > 0.4, 1.0, 0.1) : BossDraw w
    If dieT >= 8.2 Then bossOn = False : Return True
    Return False
End Function
