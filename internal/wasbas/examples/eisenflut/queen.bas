' EISENFLUT - queen.bas: the Swarm Queen, a 38 m flying crown of iron blades with a violet-red core. Phase 1 her
' four engine pods, phase 2 the core opens after each attack run while she breathes a sweeping beam, phase 3 rage.
Import state
Import maths
Import kit
Import terrain
Import fx
Import sfx
Import shots
Import swarm
Public Dim qnPhase As Integer ' 0 absent, 1 pods, 2 core, 3 rage, 4 falling, 5 dead
Public Dim qnX, qnY, qnZ As Double
Dim qnPiv, qnCrown, qnCore, qnPod(3), qnT0(3), qnBody, qnShield As Integer
Dim podHp(3), coreHp, maxHp, ang, t, openT, fall, vy, sx, sz, fire, alt As Double
Dim act As Integer ' 0 circling, 1 warning, 2 attack, 3 recovering
' Removes her, her target slots and her boss bar.
Public Sub QueenReset()
    Dim k As Integer
    If qnPiv <> 0 Then FreeEntity qnPiv: qnPiv = 0
    For k = 0 To 3 : TargetFree qnT0(k): qnT0(k) = -1 : Next : TargetFree qnBody: TargetFree qnShield: qnBody = -1: qnShield = -1
    If qnPhase > 0 Then bossOn = False
    qnPhase = 0
End Sub
' Strut is a bent beam: two tubes through a knee, with a dark foot plate.
Public Sub stStrut(m As Integer, a As Double, r0 As Double, y1 As Double, r1 As Double, w As Double)
    Dim c As Double = CosR(a) : Dim s As Double = SinR(a)
    Tube m, c * r0, 0, s * r0, c * (r0 + r1) * 0.55, y1 * 0.72, s * (r0 + r1) * 0.55, w, w * 0.8, 6, RGB(92, 90, 94) : Tube m, c * (r0 + r1) * 0.55, y1 * 0.72, s * (r0 + r1) * 0.55, c * r1, y1, s * r1, w * 0.8, w * 0.55, 6, RGB(52, 52, 60)
    Box m, c * r0, 0.4, s * r0, w * 4.5, 1.4, w * 4.5, RGB(128, 76, 50), 0.75, 0.2
End Sub
' Hoop is a ring of n chords, tilted by the current KitPose.
Public Sub stHoop(m As Integer, y As Double, r As Double, w As Double, col As Integer, n As Integer)
    Dim i As Integer
    For i = 0 To n - 1
        Dim a As Double = i * 6.28318 / n : Dim b As Double = a + 6.28318 / n
        Tube m, CosR(a) * r, y, SinR(a) * r, CosR(b) * r, y, SinR(b) * r, w, w, 6, col
    Next
End Sub
' Drum is a lathed plinth or tank: foot, waist and lip.
Public Sub stDrum(m As Integer, x As Double, y As Double, z As Double, r As Double, h As Double, top As Double, col As Integer, n As Integer)
    KitP 0, 0: KitP r, 0: KitP r, h * 0.12: KitP r * 0.93, h * 0.2: KitP top * 1.02, h * 0.86: KitP top * 1.1, h: KitP 0, h : KitLathe m, x, y, z, n, col
End Sub
' Blade is one curved iron sword of the crown, swept up and out from the hub.
Sub Blade(m As Integer, g As Integer, a As Double, ln As Double, lift As Double)
    KitPose 0, 0, 0, 0, a, 0 : KitP -1.9, 0, -6: KitP 1.9, 0, -6: KitP 1.2, lift * 0.45, -6 - ln * 0.55: KitP -1.2, lift * 0.45, -6 - ln * 0.55: KitFace m, RGB(138, 130, 144), 0, -4, -10
    KitP -1.2, lift * 0.45, -6 - ln * 0.55: KitP 1.2, lift * 0.45, -6 - ln * 0.55: KitP 0, lift, -6 - ln: KitFace m, RGB(170, 160, 176), 0, -4, -10
    KitP -1.9, 0, -6: KitP 0, -1.4, -7: KitP -1.2, lift * 0.45, -6 - ln * 0.55: KitFace m, RGB(86, 80, 96), 0, 5, -8 : KitP 1.9, 0, -6: KitP 0, -1.4, -7: KitP 1.2, lift * 0.45, -6 - ln * 0.55: KitFace m, RGB(86, 80, 96), 0, 5, -8
    KitP 0, -1.4, -7: KitP -1.2, lift * 0.45, -6 - ln * 0.55: KitP 0, lift, -6 - ln: KitFace m, RGB(108, 100, 118), 0, 6, -10 : KitP 0, -1.4, -7: KitP 1.2, lift * 0.45, -6 - ln * 0.55: KitP 0, lift, -6 - ln: KitFace m, RGB(108, 100, 118), 0, 6, -10
    Box m, 0, 0.9, -8, 1.0, 1.6, 3.4, RGB(128, 70, 56), 0.4, 0.2 : KitGlow G_VIOLET : Tube g, 0, 0.35, -7, 0, lift * 0.45 + 0.25, -6 - ln * 0.55, 0.16, 0.12, 4, RGB(255, 255, 255) : Box g, 0, lift, -6 - ln, 0.5, 0.5, 0.5, RGB(255, 255, 255) : KitGlow -1
End Sub
' QueenSpawn brings the flying queen as the boss (bossKind 9, bossHp, bossOn).
Public Sub QueenSpawn(x As Double, z As Double)
    Dim k As Integer
    QueenReset
    Dim scale As Double = If(hard = 0, 0.8, If(hard = 2, 1.35, 1.0))
    maxHp = 2600 * scale : For k = 0 To 3 : podHp(k) = 250 * scale : Next : coreHp = maxHp - 1000 * scale : qnX = x: qnZ = z: qnY = HeightAt(x, z) + 60 : qnPhase = 1: act = 0: t = 0: openT = 0: fall = 0: ang = 0: alt = 58
    bossOn = True: bossKind = 9: bossHp = 1 : qnPiv = CreatePivot()
    Dim h As Integer = CreateMesh() : Dim g As Integer = CreateMesh()
    KitReset : For k = 0 To 7 : Blade h, g, k * 45, If(k Mod 2 = 0, 13.0, 9.0), If(k Mod 2 = 0, 7.5, 3.5) : Next : KitReset
    ' hub: an armoured double cone with spine and hanging sting
    KitP 0, -7: KitP 2.5, -5: KitP 7.5, -1.6: KitP 8.5, 0: KitP 7.0, 1.4: KitP 3.2, 2.2: KitP 0, 2.2 : KitLathe h, 0, 0, 0, 12, RGB(118, 110, 126) : Tube h, 0, -6, 0, 0, -13, 0, 1.2, 0.05, 6, RGB(100, 90, 100) : KitGlow G_RED
    For k = 0 To 11 : Box g, CosR(k * 0.5236) * 8.3, 0.15, SinR(k * 0.5236) * 8.3, 0.7, 0.35, 0.7, RGB(255, 255, 255) : Next : KitGlow -1
    Hull h, 0.7, 0.4: EntityParent h, qnPiv, False : KitPalette g, 3.4: EntityParent g, qnPiv, False
    ' inner crown, turning against the outer one
    Dim c As Integer = CreateMesh() : Dim cg As Integer = CreateMesh()
    For k = 0 To 5 : KitPose 0, 2.5, 0, 0, k * 60, 0 : Box c, 0, 2.4, -5.2, 1.0, 5.5, 1.6, RGB(108, 96, 112), 0.15, 0.15 : KitGlow G_VIOLET : Box cg, 0, 5.5, -5.2, 0.34, 0.9, 0.34, RGB(255, 255, 255) : KitGlow -1 : Next : KitReset
    Hull c, 0.7, 0.35: EntityParent c, qnPiv, False : KitPalette cg, 4: EntityParent cg, c, False : qnCrown = c
    ' the core
    qnCore = CreateSphere(20) : EntityParent qnCore, qnPiv, False : PositionEntity qnCore, 0, 4.2, 0 : Glow qnCore, G_VIOLET, 2
    For k = 0 To 3
        Dim p As Integer = CreateMesh() : Dim pg As Integer = CreateMesh()
        KitP 0, -3.2: KitP 1.4, -2.6: KitP 2.1, 0: KitP 1.7, 2: KitP 0, 2.8 : KitLathe p, 0, 0, 0, 10, RGB(112, 100, 108) : Box p, 0, 0.4, 0, 5.4, 0.5, 1.2, RGB(128, 70, 56), 0.6, 0.15 : KitGlow G_ORANGE
        stDrum pg, 0, -2.9, 0, 1.1, 0.5, 1.1, RGB(255, 255, 255), 10 : stDrum pg, 0, -0.5, 0, 1.9, 0.5, 1.9, RGB(255, 255, 255), 10 : KitGlow -1 : Hull p, 0.7, 0.4: KitPalette pg, 4 : EntityParent pg, p, False : EntityParent p, qnPiv, False
        qnPod(k) = p : PositionEntity p, If(k < 2, 14.0, -14.0), -3, If(k Mod 2 = 0, 9.0, -9.0) : qnT0(k) = TargetNew(T_WEAK)
    Next
    qnShield = TargetNew(T_ARMOR) : Sfx X_ROAR, qnX, qnY, qnZ, 2
End Sub
' Breath sweeps a beam from the core across the tank, after a thin warning line has shown its way.
Sub Breath(k As Double, warn As Boolean)
    Dim ox As Double = qnX : Dim oy As Double = qnY + 4 : Dim swing As Double = SinR(k * 3.14159 - 1.5708) * 26 / (Dist3(sx - qnX, 0, sz - qnZ) + 1) : Dim gx As Double = sx + swing * (sz - qnZ) : Dim gz As Double = sz - swing * (sx - qnX)
    Dim gy As Double = HeightAt(gx, gz) + 0.5
    If warn Then
        Beam ox, oy, qnZ, gx, gy, gz, 0.12, G_RED
    Else
        Beam ox, oy, qnZ, gx, gy, gz, 1.6 + SinR(gt * 50) * 0.25, G_VIOLET : Flash gx, gy + 1, gz, G_VIOLET, 900 : If Rn() < dt * 30 Then Spark gx, gy, gz, 8, G_VIOLET
        If Rn() < dt * 10 Then Puff gx, gy, gz, 2.5, 2, 0.1
        If Abs(plX - gx) < 4 AndAlso Abs(plZ - gz) < 4 Then HurtPlayer dt * (18 + hard * 8), qnX, qnZ
    End If
End Sub
' Burning, tumbling fall that ends in a large crater.
Sub Falling()
    fall += dt : vy -= 9 * dt : qnY += vy * dt : qnX += 6 * dt : PositionEntity qnPiv, qnX, qnY, qnZ : RotateEntity qnPiv, fall * 9, fall * 40, fall * 14 : If Rn() < dt * 8 Then Boom qnX + RnR(-12, 12), qnY + RnR(-4, 6), qnZ + RnR(-12, 12), RnR(4, 9)
    Puff qnX + RnR(-6, 6), qnY + 3, qnZ + RnR(-6, 6), 5, 4, 0.1 : If qnY > HeightAt(qnX, qnZ) + 3 Then Exit Sub
    Boom qnX, qnY, qnZ, 60 : Crater qnX, qnZ, 30, 9 : Ring qnX, qnY, qnZ, 90, 1.4, G_VIOLET : shake = Max(shake, 1.5) : slowT = 1.5 : FreeEntity qnPiv: qnPiv = 0 : qnPhase = 5: bossOn = False : SwarmMood 0, qnX, qnY + 30, qnZ, 0
End Sub
' QueenStep flies her, opens her weak points, runs her attacks and keeps the swarm around her.
Public Sub QueenStep()
    Dim k As Integer
    If qnPhase = 0 OrElse qnPhase = 5 Then Exit Sub
    If qnPhase = 4 Then Falling : Exit Sub
    t += dt
    Dim rage As Double = If(qnPhase = 3, 1.7, 1.0)
    ang += dt * 0.11 * rage
    Dim goalY As Double = If(qnPhase = 3 AndAlso act = 2, 24.0, alt + SinR(gt * 0.5) * 8) : Dim tx As Double = plX + CosR(ang) * If(qnPhase = 3 AndAlso act = 2, 12.0, 88.0) : Dim tz As Double = plZ + SinR(ang) * If(qnPhase = 3 AndAlso act = 2, 12.0, 88.0)
    qnX = Ease(qnX, tx, 0.5 * rage) : qnZ = Ease(qnZ, tz, 0.5 * rage) : qnY = Ease(qnY, Max(HeightAt(qnX, qnZ), HeightAt(plX, plZ)) + goalY, 0.8) : PositionEntity qnPiv, qnX, qnY, qnZ
    RotateEntity qnPiv, SinR(gt * 0.7) * 5, gt * 9 * rage, CosR(gt * 0.6) * 5 : RotateEntity qnCrown, 0, -gt * 40 * rage, 0 : SwarmMoodShell
    ' attack cycle: warning, attack, recovery
    Dim span As Double = If(act = 0, 6.5 / rage, If(act = 1, 1.5, If(act = 2, 3.0, 4.5)))
    If t > span Then
        t = 0 : act = (act + 1) Mod 4 : If act = 1 Then Sfx X_ROAR, qnX, qnY, qnZ, 1.5: Ring qnX, qnY + 4, qnZ, 26, 1.2, G_RED
        If act = 2 Then sx = plX + plVX * 0.6: sz = plZ + plVZ * 0.6: fire = 0
    End If
    Dim open As Boolean = qnPhase >= 2 AndAlso (act >= 2 OrElse qnPhase = 3)
    If act = 1 AndAlso qnPhase >= 2 Then Breath 0, True
    If act = 2 Then
        If qnPhase = 2 Then Breath t / 3, False
        fire -= dt
        If fire <= 0 Then
            If qnPhase = 1 Then ' volleys of plasma from her blade tips
                fire = 0.45 : For k = -1 To 1 : ShotAt 1, qnX, qnY + 2, qnZ, sx + k * 9, plY, sz + k * 4, 38, 9 + hard * 3 : Next
            ElseIf qnPhase = 3 Then ' spiral
                fire = 0.1
                Dim a As Double = t * 7
                ShotAt 1, qnX, qnY, qnZ, sx + CosR(a) * (14 - t * 4), plY, sz + SinR(a) * (14 - t * 4), 42, 7 + hard * 2
            Else
                fire = 0.7 : ShotAt 3, qnX + RnR(-14, 14), qnY, qnZ + RnR(-14, 14), plX, plY + 1, plZ, 28, 8 + hard * 2
            End If
        End If
    End If
    Dim pulse As Double = If(act = 1, 1 + t * 2.5, If(open, 2.2 + SinR(gt * 9) * 0.6, 0.5))
    EntityEmissive qnCore, If(open OrElse act = 1, RGB(255, 40, 90), RGB(150, 60, 255)), pulse * 1.6
    Dim cs As Double = 5.2 + If(open, 0.9 + SinR(gt * 9) * 0.3, 0.0)
    ScaleEntity qnCore, cs, cs, cs : Harm open : If qnPhase = 3 AndAlso act = 3 AndAlso t < dt * 1.5 Then SwarmMood 1, qnX, qnY, qnZ, 0
End Sub
' The shell of drones follows her; in rage it breaks off for swarm lances during the recovery.
Sub SwarmMoodShell()
    If qnPhase = 3 AndAlso act = 3 Then Exit Sub
    SwarmMood 3, qnX, qnY + 2, qnZ, If(act = 2, 34.0, 26.0)
End Sub
' Harm moves her target slots, collects damage and changes the phase.
Sub Harm(open As Boolean)
    Dim k, alive As Integer : Dim yaw As Double = gt * 9 * If(qnPhase = 3, 1.7, 1.0) * D2R
    For k = 0 To 3
        If qnT0(k) >= 0 Then
            Dim lx As Double = If(k < 2, 14.0, -14.0) : Dim lz As Double = If(k Mod 2 = 0, 9.0, -9.0) : Dim px As Double = qnX + lx * CosR(yaw) + lz * SinR(yaw) : Dim pz As Double = qnZ - lx * SinR(yaw) + lz * CosR(yaw)
            TargetAt qnT0(k), px, qnY - 3, pz, 3.4
            Dim d As Double = TargetHurt(qnT0(k))
            podHp(k) -= d : If d > 0 Then Spark px, qnY - 3, pz, 6, G_ORANGE
            If podHp(k) <= 0 Then
                Boom px, qnY - 3, pz, 9 : FreeEntity qnPod(k) : TargetFree qnT0(k): qnT0(k) = -1 : Reward 250, 20
            Else
                alive += 1 : Beam px, qnY - 6, pz, px, qnY - 11, pz, 0.7, G_ORANGE
            End If
        End If
    Next
    If open <> (qnBody >= 0) Then
        TargetFree qnShield: TargetFree qnBody: qnShield = -1: qnBody = -1 : If open Then qnBody = TargetNew(T_BOSS) Else qnShield = TargetNew(T_ARMOR)
    End If
    TargetAt qnShield, qnX, qnY, qnZ, 9 : TargetAt qnBody, qnX, qnY + 3, qnZ, 7.5
    Dim hit As Double = TargetHurt(qnBody)
    coreHp -= hit : If hit > 0 Then Spark qnX, qnY + 4, qnZ, 8, G_VIOLET
    Dim total As Double = Max(0.0, coreHp)
    For k = 0 To 3 : total += Max(0.0, podHp(k)) : Next : bossHp = total / maxHp
    If qnPhase = 1 AndAlso alive = 0 Then qnPhase = 2: t = 0: act = 1: Boom qnX, qnY, qnZ, 14
    If qnPhase = 2 AndAlso bossHp < 0.3 Then qnPhase = 3: t = 0: act = 1: Sfx X_ROAR, qnX, qnY, qnZ, 2
    If coreHp <= 0 Then TargetFree qnBody: TargetFree qnShield: qnBody = -1: qnShield = -1 : qnPhase = 4: vy = 2 : Reward 3000, 200 : SwarmMood 3, qnX, qnY, qnZ, 60
End Sub
