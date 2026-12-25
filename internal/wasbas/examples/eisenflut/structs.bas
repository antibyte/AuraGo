' EISENFLUT - structs.bas: relays, shield generators, foundries and the friendly reactor and outpost. Each one is
' a hull mesh, a glow mesh and moving parts under one pivot, with target slots, damage states and a staged collapse.
Import state
Import maths
Import kit
Import terrain
Import fx
Import sfx
Import swarm
Import flock
Import queen
Const NS = 15
Dim stK(NS), stPiv(NS), stA(NS), stB(NS), stDome(NS), stHull(NS), stT0(NS), stT1(NS), stWarn(NS), stC(NS, 2) As Integer
Dim stX(NS), stY(NS), stZ(NS), stHP(NS), stMax(NS), stT(NS), stFall(NS), stFlash(NS), stCH(NS, 2) As Double
Dim stN As Integer
Dim IRON As Integer = RGB(92, 90, 94) : Dim DARK As Integer = RGB(52, 52, 60) : Dim RUST As Integer = RGB(128, 76, 50) : Dim WHITE As Integer = RGB(226, 222, 210) : Dim GREY As Integer = RGB(120, 124, 132)
' Frees every structure, its target slots and the queen.
Public Sub StructsReset()
    Dim i, k As Integer
    For i = 0 To stN - 1
        If stPiv(i) <> 0 Then FreeEntity stPiv(i): stPiv(i) = 0
        TargetFree stT0(i): TargetFree stT1(i) : For k = 0 To 2 : TargetFree stC(i, k): stC(i, k) = -1 : Next
    Next
    stN = 0 : QueenReset
End Sub
' Part hangs a mesh under the pivot p and paints it: glow meshes shine, hull meshes take the armour texture.
Function Part(p As Integer, m As Integer, glow As Boolean) As Integer
    If glow Then KitPalette m, 3.2 Else Hull m, 0.55, 0.5
    EntityParent m, p, False : Return m
End Function
' 26 m lattice mast on struts with two turning dishes and red beacons.
Sub Relay(i As Integer, h As Integer, g As Integer)
    Dim k, j As Integer
    stDrum h, 0, -1.5, 0, 5.2, 3.6, 3.4, DARK, 8 : For k = 0 To 2 : stStrut h, k * 2.0944, 8.4, 9, 1.0, 0.45 : Next
    For k = 0 To 3
        Dim a As Double = k * 1.5708 + 0.785
        Tube h, CosR(a) * 2.1, 1.5, SinR(a) * 2.1, CosR(a) * 0.55, 23, SinR(a) * 0.55, 0.24, 0.16, 5, IRON
        For j = 0 To 5
            Dim y As Double = 2 + j * 3.5 : Dim r0 As Double = 2.1 - (y - 1.5) * 0.072 : Dim r1 As Double = 2.1 - (y + 2) * 0.072
            Tube h, CosR(a) * r0, y, SinR(a) * r0, CosR(a + 1.5708) * r1, y + 3.5, SinR(a + 1.5708) * r1, 0.09, 0.09, 4, DARK
        Next
    Next
    Tube h, 0, 0, 0, 0, 23, 0, 0.75, 0.45, 8, GREY : stDrum h, 0, 11.4, 0, 2.6, 1.0, 2.4, IRON, 8 : stDrum h, 0, 22.6, 0, 1.9, 1.4, 1.3, DARK, 8 : Tube h, 0, 24, 0, 0, 28.5, 0, 0.3, 0.05, 6, GREY
    For k = 0 To 3 : KitPose 0, 0, 0, 0, k * 90, 0 : Box h, 0, 23.3, -2.4, 0.3, 2.6, 1.5, RUST, 0.4 : KitGlow G_RED : Box g, 0, 12.55, -2.55, 0.9, 0.22, 0.18, WHITE : Box g, 0, 3 + k * 4.4, -0.8, 0.14, 1.5, 0.14, WHITE : KitGlow -1 : Next : KitReset
    KitGlow G_RED : Box g, 0, 28.7, 0, 0.55, 0.55, 0.55, WHITE, 0.6, 0.15 : KitGlow -1
    Dim d As Integer = CreateMesh()
    For k = 0 To 1
        KitPose 0, 0, 0, 0, k * 180, 0 : Tube d, 0, 16.5, 0, 0, 17.4, -3.4, 0.22, 0.16, 6, IRON : KitPose 0, 17.4, If(k = 0, -3.6, 3.6), 78, k * 180, 0
        KitP 0.05, 0: KitP 1.4, 0.05: KitP 2.45, 0.34: KitP 2.5, 0.46: KitP 2.3, 0.44: KitP 1.3, 0.16: KitP 0.05, 0.12 : KitLathe d, 0, 0, 0, 14, GREY : Tube d, 0, 0.2, 0, 0, 1.6, 0, 0.07, 0.07, 4, DARK
    Next
    KitReset : stA(i) = Part(stPiv(i), d, False)
End Sub
' 14 m dome generator: glowing column, two gyro rings, three coolers outside the shield.
Sub Generator(i As Integer, h As Integer, g As Integer)
    Dim k As Integer
    stDrum h, 0, -1.5, 0, 9.5, 3.4, 8.2, DARK, 10 : stDrum h, 0, 1.8, 0, 5.5, 2.6, 3.6, IRON, 10 : Tube h, 0, 4, 0, 0, 11, 0, 2.2, 1.5, 10, DARK : stDrum h, 0, 10.6, 0, 3.2, 1.8, 1.6, RUST, 10 : Tube h, 0, 12, 0, 0, 14.5, 0, 0.5, 0.1, 6, GREY
    KitGlow G_CYAN : For k = 0 To 4 : stDrum g, 0, 4.8 + k * 1.25, 0, 2.45 - k * 0.14, 0.34, 2.45 - k * 0.14, WHITE, 10 : Next : Box g, 0, 14.7, 0, 0.6, 0.9, 0.6, WHITE, 0.2 : KitGlow -1
    For k = 0 To 5 : stStrut h, k * 1.0472 + 0.5236, 10.2, 8.2, 3.2, 0.5 : Next
    Dim a As Integer = CreateMesh() : Dim b As Integer = CreateMesh()
    stHoop a, 0, 5.4, 0.36, IRON, 16 : stHoop b, 0, 4.3, 0.3, GREY, 14 : For k = 0 To 3 : KitPose 0, 0, 0, 0, k * 90, 0 : Box a, 0, 0, -5.4, 1.6, 1.1, 1.0, RUST, 0.7, 0.15 : Box b, 0, 0, -4.3, 0.9, 0.9, 0.7, DARK, 0.7, 0.1 : Next : KitReset
    stA(i) = Part(stPiv(i), a, False) : stB(i) = Part(stPiv(i), b, False) : PositionEntity stA(i), 0, 7.6, 0 : PositionEntity stB(i), 0, 7.6, 0
    ' three coolers outside the dome: finned tanks with a glowing belly
    For k = 0 To 2
        Dim an As Double = k * 2.0944 + 1.0 : Dim x As Double = CosR(an) * 16 : Dim z As Double = SinR(an) * 16 : Dim cy As Double = HeightAt(stX(i) + x, stZ(i) + z) - stY(i)
        stDrum h, x, cy - 1, z, 2.6, 2.2, 2.0, DARK, 8 : stDrum h, x, cy + 4.6, z, 1.9, 1.6, 0.9, IRON, 8
        Dim j As Integer
        For j = 0 To 5
            Dim fa As Double = j * 1.0472
            Box h, x + CosR(fa) * 1.75, cy + 3, z + SinR(fa) * 1.75, 0.34, 3.6, 0.34, GREY
        Next
        Tube h, x * 0.88, cy + 1, z * 0.88, x * 0.5, 2.5, z * 0.5, 0.55, 0.55, 6, RUST : stCH(i, k) = 90 : stC(i, k) = TargetNew(T_WEAK) : TargetAt stC(i, k), stX(i) + x, stY(i) + cy + 3, stZ(i) + z, 2.4
    Next
    stDome(i) = CreateSphere(28) : ScaleEntity stDome(i), 25, 25, 25 : EntityParent stDome(i), stPiv(i), False : PositionEntity stDome(i), 0, 5, 0 : EntityColor stDome(i), RGB(40, 140, 200) : EntityEmissive stDome(i), RGB(60, 200, 255), 0.35
    EntityAlpha stDome(i), 0.2 : EntityShadow stDome(i), False, False
End Sub
' 40 m smelter: chimneys, pipes, toothed maw and a running conveyor.
Sub Foundry(i As Integer, h As Integer, g As Integer)
    Dim k As Integer
    Box h, 0, 5, -4, 40, 13, 22, IRON, 0.86, 0.9 : Box h, 0, 14, -6, 28, 7, 16, DARK, 0.8, 0.7 : Box h, 0, 19, -7, 18, 4, 10, RUST, 0.7, 0.5
    For k = 0 To 4
        Dim x As Double = -18 + k * 9
        If k <> 2 Then Box h, x, 4, 8.2, 2.4, 11, 4.5, DARK, 0.5, 0.35
        Box h, x, 11.6, -4, 1.2, 1.6, 23, GREY, 1.0, 0.25
    Next
    For k = 0 To 1
        Dim cx As Double = If(k = 0, -12, 12.5)
        stDrum h, cx, 14, -9, 3.6, 17 - k * 3, 2.3, DARK, 10 : stDrum h, cx, 29.5 - k * 3, -9, 2.9, 1.6, 2.9, RUST, 10 : KitGlow G_ORANGE : stDrum g, cx, 24 - k * 3, -9, 2.75, 0.4, 2.75, WHITE, 10
        stDrum g, cx, 30.9 - k * 3, -9, 2.3, 0.3, 2.3, WHITE, 10 : KitGlow -1 : Tube h, cx, 13, -2, cx * 1.55, 5, -2, 1.3, 1.3, 8, RUST : Tube h, cx * 1.55, 5, -2, cx * 1.55, -1, -2, 1.3, 1.6, 8, RUST
    Next
    ' the maw: a frame, teeth, and the melt behind them
    Box h, 0, 10.3, 7.6, 17, 2.6, 3.4, RUST, 0.9, 0.5 : Box h, -8.4, 4.5, 7.6, 2.6, 10, 3.4, RUST, 1.0, 0.4 : Box h, 8.4, 4.5, 7.6, 2.6, 10, 3.4, RUST, 1.0, 0.4 : KitGlow G_ORANGE : Box g, 0, 2.6, 7.1, 13.6, 4.2, 0.3, WHITE : KitGlow G_RED
    Box g, 0, 6.4, 7.1, 13.6, 3.2, 0.3, WHITE : KitGlow G_AMBER : For k = 0 To 9 : Box g, -15.5 + If(k > 4, 22.5, 0.0) + (k Mod 5) * 2.2, 8.4, 7.15, 0.8, 0.5, 0.2, WHITE : Next : KitGlow -1
    For k = 0 To 6 : Box h, -6 + k * 2.0, 8.3, 8.6, 1.2, 2.6 + (k And 1), 0.9, DARK, 2.2 : Box h, -6 + k * 2.0, 0.8, 8.6, 1.2, 1.8, 0.9, DARK, 0.2 : Next : Box h, 0, -0.2, 17, 12, 1.4, 18, DARK, 0.95, 0.3
    Box h, -6.2, 0.9, 17, 0.6, 1.2, 18, GREY : Box h, 6.2, 0.9, 17, 0.6, 1.2, 18, GREY
    Dim belt As Integer = CreateMesh()
    KitGlow G_ORANGE : For k = 0 To 5 : Box belt, 0, 0.62, k * 3.0, 9.5, 0.14, 0.7, WHITE : Next : KitGlow -1 : stA(i) = Part(stPiv(i), belt, True)
End Sub
' White containment dome between two cooling towers with a field ring.
Sub Reactor(i As Integer, h As Integer, g As Integer)
    Dim k As Integer
    stDrum h, 0, -1.5, 0, 17, 3, 16, GREY, 16 : KitP 0, 0: KitP 9, 0: KitP 9, 5: KitP 8.2, 8.5: KitP 6, 11.6: KitP 3, 13.4: KitP 0, 14 : KitLathe h, 0, 1, 0, 18, WHITE, True : KitGlow G_CYAN : stDrum g, 0, 6, 0, 9.12, 0.5, 9.12, WHITE, 18
    Box g, 0, 15.4, 0, 1.6, 1.4, 1.6, WHITE, 0.3, 0.3 : KitGlow -1
    For k = 0 To 1
        Dim x As Double = If(k = 0, -13, 13)
        KitP 0, 0: KitP 4.6, 0: KitP 3.1, 7: KitP 2.7, 11: KitP 3.3, 15: KitP 2.9, 15: KitP 2.4, 11: KitP 0, 11 : KitLathe h, x, 0, -4, 14, WHITE, True : KitGlow G_CYAN : stDrum g, x, 13.6, -4, 3.3, 0.3, 3.3, WHITE, 14 : KitGlow -1
        Tube h, x * 0.75, 3, -3, x * 0.4, 6.5, -1, 0.9, 0.9, 8, GREY
    Next
    For k = 0 To 7 : KitPose 0, 0, 0, 0, k * 45 + 22.5, 0 : Box h, 0, 3, -10.4, 2.0, 5.4, 2.6, GREY, 0.45, 0.3 : KitGlow G_AMBER : Box g, 0, 1.9, -15.8, 2.4, 0.35, 0.35, WHITE : KitGlow -1 : Next : KitReset
    Dim a As Integer = CreateMesh()
    stHoop a, 0, 11.4, 0.32, GREY, 20 : KitGlow G_CYAN : For k = 0 To 5 : Box a, CosR(k * 1.0472) * 11.4, 0, SinR(k * 1.0472) * 11.4, 0.8, 0.8, 0.8, WHITE, 1, 0.2 : Next : KitGlow -1 : stA(i) = Part(stPiv(i), a, False) : PositionEntity stA(i), 0, 9, 0
End Sub
' Octagonal friendly bunker with masts and two turrets.
Sub Outpost(i As Integer, h As Integer, g As Integer)
    Dim k As Integer
    stDrum h, 0, -1.5, 0, 12, 4, 11, GREY, 8 : stDrum h, 0, 2.4, 0, 7.5, 4.2, 6.2, WHITE, 8 : stDrum h, 0, 6.6, 0, 4.2, 2.6, 3.4, WHITE, 8
    For k = 0 To 7
        KitPose 0, 0, 0, 0, k * 45 + 22.5, 0 : Box h, 0, 3.2, -11.6, 7.4, 2.4, 1.0, WHITE, 0.8, 0.25 : Box h, 0, 2.3, -12.4, 1.2, 3.4, 1.2, GREY, 0.5 : KitGlow G_AMBER : Box g, 0, 4.7, -7.0, 2.2, 0.55, 0.2, WHITE : KitGlow G_CYAN
        Box g, 0, 3.0, -12.2, 4.6, 0.18, 0.16, WHITE : KitGlow -1
    Next
    KitReset
    For k = 0 To 2
        Dim x As Double = -2.6 + k * 2.6 : Dim top As Double = If(k = 1, 19.0, 14.0)
        Tube h, x, 8, 1, x, top, 1, 0.24, 0.08, 6, GREY : Box h, x, top - 2.5, 1, 1.8, 0.14, 0.14, GREY : Box h, x, top - 3.6, 1, 1.2, 0.14, 0.14, GREY : KitGlow If(k = 1, G_AMBER, G_CYAN) : Box g, x, top + 0.2, 1, 0.45, 0.45, 0.45, WHITE : KitGlow -1
    Next
    ' two turrets that turn to the drones
    For k = 0 To 1
        Dim t As Integer = CreateMesh()
        stDrum t, 0, 0, 0, 1.9, 1.7, 1.3, WHITE, 8 : Box t, -0.55, 1.2, -1.9, 0.32, 0.32, 3.2, DARK : Box t, 0.55, 1.2, -1.9, 0.32, 0.32, 3.2, DARK : Box t, 0, 1.9, 0.2, 1.4, 0.7, 1.4, GREY, 0.6, 0.15
        Dim e As Integer = Part(stPiv(i), t, False)
        PositionEntity e, If(k = 0, -8.0, 8.0), 2.6, If(k = 0, 4.0, -4.0) : stDrum h, If(k = 0, -8.0, 8.0), 0, If(k = 0, 4.0, -4.0), 2.6, 2.7, 2.2, GREY, 8 : If k = 0 Then stA(i) = e Else stB(i) = e
    Next
End Sub
' StructNew builds a structure (S_...) on the ground and returns its index.
Public Function StructNew(kind As Integer, x As Double, z As Double) As Integer
    Dim i As Integer = stN
    If i > NS Then Return -1
    stN += 1 : stK(i) = kind: stX(i) = x: stZ(i) = z: stY(i) = HeightAt(x, z) : stA(i) = 0: stB(i) = 0: stDome(i) = 0: stT(i) = 0: stFall(i) = 0: stFlash(i) = 0: stWarn(i) = 0
    stT0(i) = -1: stT1(i) = -1: stC(i, 0) = -1: stC(i, 1) = -1: stC(i, 2) = -1 : stMax(i) = If(kind = S_RELAY, 260, If(kind = S_GENERATOR, 320, If(kind = S_FOUNDRY, 750, 1000))) : stHP(i) = stMax(i) : stPiv(i) = CreatePivot()
    PositionEntity stPiv(i), x, stY(i), z
    Dim h As Integer = CreateMesh() : Dim g As Integer = CreateMesh()
    KitReset
    Select Case kind
        Case S_RELAY
            Relay i, h, g : stT0(i) = TargetNew(T_STRUCT): TargetAt stT0(i), x, stY(i) + 7, z, 4.5 : stT1(i) = TargetNew(T_STRUCT): TargetAt stT1(i), x, stY(i) + 19, z, 4.5
        Case S_GENERATOR
            Generator i, h, g : stT0(i) = TargetNew(T_ARMOR): TargetAt stT0(i), x, stY(i) + 5, z, 12.5
        Case S_FOUNDRY
            Foundry i, h, g : stT0(i) = TargetNew(T_STRUCT): TargetAt stT0(i), x - 9, stY(i) + 9, z, 13 : stT1(i) = TargetNew(T_STRUCT): TargetAt stT1(i), x + 9, stY(i) + 9, z, 13
        Case S_REACTOR: Reactor i, h, g
        Case Else: Outpost i, h, g
    End Select
    KitReset : stHull(i) = Part(stPiv(i), h, False) : Part stPiv(i), g, True : Return i
End Function
' StructsLeft counts the standing structures of a kind; StructHp is 0-1 for one of them.
Public Function StructsLeft(kind As Integer) As Integer
    Dim i, n As Integer
    For i = 0 To stN - 1
        If stK(i) = kind AndAlso stHP(i) > 0 Then n += 1
    Next
    Return n
End Function
' 0 for a fallen or unknown structure.
Public Function StructHp(i As Integer) As Double
    If i < 0 OrElse i >= stN Then Return 0
    Return Max(0.0, stHP(i) / stMax(i))
End Function
' Place of a structure, fallen or not.
Public Function StructX(i As Integer) As Double
    Return If(i >= 0 AndAlso i < stN, stX(i), 0.0)
End Function
' Place of a structure, fallen or not.
Public Function StructZ(i As Integer) As Double
    Return If(i >= 0 AndAlso i < stN, stZ(i), 0.0)
End Function
' StructHurt damages one structure; at zero the staged collapse begins and the player is rewarded.
Public Sub StructHurt(i As Integer, d As Double)
    If d <= 0 OrElse stHP(i) <= 0 Then Exit Sub
    Dim before As Double = stHP(i)
    stHP(i) -= d : stFlash(i) = 0.12 : heat = Max(heat, 0.55)
    Dim friendly As Boolean = stK(i) >= S_REACTOR
    If friendly Then
        Dim half As Double = stMax(i) * 0.5
        If (before > half AndAlso stHP(i) <= half) OrElse (before > half * 0.5 AndAlso stHP(i) <= half * 0.5) Then SfxUi X_ALARM
    End If
    If stHP(i) > 0 Then Exit Sub
    TargetFree stT0(i): TargetFree stT1(i): stT0(i) = -1: stT1(i) = -1 : stFall(i) = 0.01 : If Not friendly Then Reward 500, 40
    Boom stX(i), stY(i) + 8, stZ(i), 9
End Sub
' Collapse shudders, leans and sinks the structure between explosions, then leaves a crater and rubble.
Sub Collapse(i As Integer)
    Dim was As Double = stFall(i)
    stFall(i) += dt
    Dim t As Double = stFall(i) : Dim tall As Double = If(stK(i) = S_RELAY, 24, If(stK(i) = S_FOUNDRY, 22, 13)) : Dim lean As Double = t * t * If(stK(i) = S_RELAY, 5.5, 1.3)
    PositionEntity stPiv(i), stX(i) + SinR(t * 41) * 0.25, stY(i) - Max(0.0, t - 1) * Max(0.0, t - 1) * tall * 0.09, stZ(i) : RotateEntity stPiv(i), -lean * 0.5, t * 2, -lean
    If Int(t * 5) <> Int(was * 5) AndAlso t < 3.4 Then
        Dim bx As Double = stX(i) + RnR(-9, 9) : Dim by As Double = stY(i) + RnR(1, tall * (1 - t * 0.2)) : Dim bz As Double = stZ(i) + RnR(-9, 9)
        Boom bx, by, bz, RnR(3, 7) : Puff bx, stY(i) + 2, bz, 8, 5, 0.18
    End If
    If t < 3.6 Then Exit Sub
    Boom stX(i), stY(i) + 4, stZ(i), If(stK(i) = S_FOUNDRY, 30, 20) : Crater stX(i), stZ(i), If(stK(i) = S_FOUNDRY, 22, 14), 3.5 : FreeEntity stPiv(i) : stPiv(i) = 0: stFall(i) = -1
    ' rubble: broken slabs and girders in the pit
    Dim m As Integer = CreateMesh() : Dim k As Integer
    For k = 0 To 27
        Dim x As Double = stX(i) + RnR(-11, 11) : Dim z As Double = stZ(i) + RnR(-11, 11)
        KitPose x, HeightAt(x, z) + 0.3, z, RnR(-50, 50), RnR(0, 360), RnR(-50, 50)
        If k < 18 Then
            Box m, 0, 0, 0, RnR(1, 4), RnR(0.4, 1.4), RnR(1, 3.5), If(k Mod 3 = 0, RUST, DARK), 0.7
        Else
            Tube m, -3, 0, 0, RnR(2, 6), RnR(0, 3), 0, 0.28, 0.2, 5, IRON
        End If
    Next
    KitReset : Hull m, 0.5, 0.65 : stPiv(i) = m
End Sub
' Smoulder lets a damaged structure smoke below half and burn below a quarter.
Sub Smoulder(i As Integer)
    Dim hp As Double = stHP(i) / stMax(i)
    If hp > 0.55 Then Exit Sub
    Dim r As Double = If(stK(i) = S_FOUNDRY, 14, 5) : Dim top As Double = If(stK(i) = S_RELAY, 18, 9)
    If Rn() < dt * 7 Then Puff stX(i) + RnR(-r, r), stY(i) + RnR(3, top), stZ(i) + RnR(-r, r), RnR(2, 4), 3.5, 0.12
    If Rn() < dt * 3 Then Spark stX(i) + RnR(-r, r), stY(i) + RnR(2, top), stZ(i) + RnR(-r, r), 14, G_AMBER
    If hp < 0.3 AndAlso Rn() < dt * 9 Then
        Dim x As Double = stX(i) + r * 0.6 * SinR(i * 3.0) : Dim z As Double = stZ(i) + r * 0.6
        Puff x, stY(i) + top * 0.6, z, 1.6, 0.6, 0.9, RGB(255, 120, 30) : Flash x, stY(i) + top * 0.6, z, G_ORANGE, 500
    End If
End Sub
' Moving parts and duties of one standing structure.
Sub Work(i As Integer)
    Dim k As Integer : Dim x As Double = stX(i) : Dim y As Double = stY(i) : Dim z As Double = stZ(i)
    stT(i) += dt
    Select Case stK(i)
        Case S_RELAY
            RotateEntity stA(i), 0, gt * 38, 0
            Dim a As Double = gt * 1.7
            Beam x, y + 28.7, z, x + CosR(a) * 24, y + 27, z + SinR(a) * 24, 0.14, G_RED : Beam x, y + 28.7, z, x - CosR(a) * 24, y + 27, z - SinR(a) * 24, 0.14, G_RED
            If stT(i) > 8 Then
                stT(i) = 0 : If swN < swMax * 7 \ 10 Then SwarmSpawn If(tiny, 6, 60), x, y + 26, z
            End If
        Case S_GENERATOR
            RotateEntity stA(i), SinR(gt * 0.7) * 34, gt * 55, CosR(gt * 0.7) * 34 : RotateEntity stB(i), CosR(gt * 1.1) * 62, -gt * 80, SinR(gt * 1.1) * 62
            Dim alive As Integer
            For k = 0 To 2
                If stC(i, k) >= 0 Then
                    stCH(i, k) -= TargetHurt(stC(i, k))
                    If stCH(i, k) <= 0 Then
                        Boom tgX(stC(i, k)), tgY(stC(i, k)), tgZ(stC(i, k)), 6 : TargetFree stC(i, k) : stC(i, k) = -1 : Reward 100, 8
                    Else
                        alive += 1 : If Rn() < dt * 4 Then Spark tgX(stC(i, k)), tgY(stC(i, k)) + 2, tgZ(stC(i, k)), 3, G_CYAN
                        Beam tgX(stC(i, k)), tgY(stC(i, k)) + 2.5, tgZ(stC(i, k)), x, y + 14.5, z, 0.12, G_CYAN
                    End If
                End If
            Next
            If stDome(i) <> 0 Then
                EntityAlpha stDome(i), 0.14 + 0.05 * SinR(gt * 3) + stFlash(i)
                If alive = 0 Then
                    FreeEntity stDome(i) : stDome(i) = 0 : TargetFree stT0(i) : stT0(i) = TargetNew(T_STRUCT) : TargetAt stT0(i), x, y + 7, z, 7.5 : Ring x, y + 2, z, 40, 0.8, G_CYAN : Sfx X_SHIELD, x, y + 8, z, 2
                ElseIf TargetHurt(stT0(i)) > 0 Then
                    stFlash(i) = 0.1
                End If
            End If
        Case S_FOUNDRY
            PositionEntity stA(i), 0, 0, 8 + (gt * 4) Mod 3.0 : If Rn() < dt * 5 Then Puff x - 12 + RnR(-1, 1), y + 32, z - 9, 3, 5, 0.25
            If Rn() < dt * 4 Then Puff x + 12.5 + RnR(-1, 1), y + 29, z - 9, 2.6, 5, 0.18
            If Rn() < dt * 6 Then Spark x + RnR(-6, 6), y + RnR(1, 6), z + 8.5, 5, G_ORANGE
            Dim was As Double = stT(i) - dt
            If stT(i) > 25 Then stT(i) = 0: AskWalker If(Rn() < 0.65, W_STRIDER, W_MORTAR), x, z + 30
            If Int(stT(i) / 11) <> Int(was / 11) AndAlso swN < swMax * 7 \ 10 Then SwarmSpawn If(tiny, 4, 40), x, y + 8, z + 10
        Case S_REACTOR
            RotateEntity stA(i), 0, gt * 24, 0 : If Int(gt * 2) <> Int((gt - dt) * 2) Then Ring x, y + 15.5, z, 6, 0.6, G_CYAN
        Case Else
            For k = 0 To 1
                Dim e As Integer = If(k = 0, stA(i), stB(i)) : Dim tx As Double = x + If(k = 0, -8.0, 8.0) : Dim tz As Double = z + If(k = 0, 4.0, -4.0) : Dim an As Double = gt * If(k = 0, 0.7, -0.55) + k * 2 : Dim ax As Double = tx + CosR(an) * 40
                Dim az As Double = tz + SinR(an) * 40 : Dim ay As Double = y + 24 + SinR(gt * 1.3 + k) * 10 : Dim hit As Integer = SwarmHit(tx, y + 4, tz, ax, ay, az, 9)
                If hit >= 0 Then ax = swHX: ay = swHY: az = swHZ
                RotateEntity e, 0, YawTo(ax - tx, az - tz), 0
                If hit >= 0 AndAlso (gt * 6 + k * 0.5) Mod 1.0 < dt * 6 Then Beam tx, y + 3.8, tz, ax, ay, az, 0.14, G_AMBER : Flash tx, y + 4, tz, G_AMBER, 250 : SwarmBlast ax, ay, az, 1.4 : Sfx X_GUN, tx, y + 4, tz, 0.4
            Next
    End Select
End Sub
' Damage, collapse and duties of all structures, then the queen.
Public Sub StructsStep()
    Dim i As Integer : Dim sting As Double = SwarmSting()
    For i = 0 To stN - 1
        If stFall(i) > 0 Then
            Collapse i
        ElseIf stFall(i) = 0 Then
            If stK(i) >= S_REACTOR AndAlso sting > 0 AndAlso Abs(stX(i) - fkPX) < 25 AndAlso Abs(stZ(i) - fkPZ) < 25 Then StructHurt i, sting : sting = 0
            Work i
            If stHP(i) > 0 Then
                If stK(i) <> S_GENERATOR OrElse stDome(i) = 0 Then StructHurt i, TargetHurt(stT0(i)) + TargetHurt(stT1(i))
                Smoulder i : stFlash(i) = Max(0.0, stFlash(i) - dt) : EntityEmissive stHull(i), RGB(255, 200, 160), stFlash(i) * 3
            End If
        End If
    Next
    QueenStep
End Sub
' QueenNew brings the flying queen as the boss (bossKind 9, bossHp, bossOn).
Public Sub QueenNew(x As Double, z As Double)
    QueenSpawn x, z
End Sub
