' EISENFLUT - walkers.bas: the walking machines in battle: strider, mortar, guard and the scorpion with its
' chain tail; hits, shocks, collapse and burning wrecks. The colossus is steered by boss.bas.
Import state
Import maths
Import kit
Import terrain
Import fx
Import sfx
Import shots
Import swarm
Import legs
Import wmodels
Import boss
Public Dim wkN As Integer ' walkers alive, bosses included
Dim mode(LGN), shot(LGN), tgB(LGN), tgW(LGN), tgA(LGN), tgA2(LGN) As Integer  : Dim tm(LGN), cd(LGN), vent(LGN), aimY(LGN), aimP(LGN), glow(LGN) As Double : Dim sax, saz, sbx, sbz, burn As Double
Dim hx, hy, hz As Double

Public Sub WalkersInit()
    Dim k, e As Integer : LegsInit
    If tiny Then Exit Sub
    For k = W_STRIDER To W_SCORPION : e = WmPart(k, 0) : FreeEntity e : Next
    BossInit
End Sub

Public Sub WalkersReset()
    Dim w As Integer
    For w = 0 To LGN
        If lgOn(w) <> 0 Then Remove w
    Next
    wkN = 0 : reqN = 0 : bossOn = False
End Sub

Sub FreeTargets(w As Integer)
    TargetFree tgB(w) : TargetFree tgW(w) : TargetFree tgA(w) : TargetFree tgA2(w) : tgB(w) = -1 : tgW(w) = -1 : tgA(w) = -1 : tgA2(w) = -1
End Sub

Sub Remove(w As Integer)
    FreeTargets w
    If lgKind(w) = W_COLOSSUS Then BossFree
    LegsFree w : lgOn(w) = 0
End Sub

' WalkerNew sends a walker (W_...) in at x, z. goalX, goalZ is what it marches to when the tank is far (9999: the tank).
' W_SCORPION and W_COLOSSUS are bosses: they set bossOn, bossKind and bossHp. Returns its index or -1.
Public Function WalkerNew(kind As Integer, x As Double, z As Double, Optional goalX As Double = 9999, Optional goalZ As Double = 9999) As Integer
    Dim w, i As Integer
    Do While w < LGN AndAlso lgOn(w) <> 0
        w += 1
    Loop
    If lgOn(w) <> 0 Then Return -1
    LegsSpawn w, kind, x, z, YawTo(plX - x, plZ - z) : lgOn(w) = 1 : mode(w) = 0 : tm(w) = 0 : cd(w) = RnR(1.5, 3) : lgWay(w) = If(Rn() < 0.5, -1, 1) : lgHideT(w) = 0 : vent(w) = 0 : shot(w) = 0
    lgGX(w) = goalX : lgGZ(w) = goalZ : lgFire(w) = 0 : aimY(w) = lgYaw(w) : aimP(w) = 0 : glow(w) = 0 : tgB(w) = -1 : tgW(w) = -1 : tgA(w) = -1 : tgA2(w) = -1
    lgHp(w) = If(kind = W_STRIDER, 260, If(kind = W_MORTAR, 340, If(kind = W_GUARD, 1200, 3000))) : wkN += 1
    If kind = W_COLOSSUS Then BossSpawn w : Return w
    lgHpMax(w) = lgHp(w)
    For i = 0 To 3 : lgPart(w, i) = WmPart(kind, i) : Next
    For i = 0 To rgN(kind) - 1 : lgEnt(w, i, 0) = WmPart(kind, 4) : lgEnt(w, i, 1) = WmPart(kind, 5) : lgEnt(w, i, 2) = WmPart(kind, 6) : Next
    tgB(w) = TargetNew(If(kind = W_SCORPION, T_BOSS, T_WALKER))
    If kind = W_GUARD Then tgW(w) = TargetNew(T_WEAK) : tgA(w) = TargetNew(T_ARMOR) : tgA2(w) = TargetNew(T_ARMOR)
    If kind = W_SCORPION Then
        tgW(w) = TargetNew(T_WEAK)
        For i = 0 To 5 : lgPart(w, 4 + i) = WmPart(kind, 7) : ScaleEntity lgPart(w, 4 + i), 1.08 - i * 0.075, 1.08 - i * 0.075, 1 : Next
        lgPart(w, 10) = WmPart(kind, 8) : lgPart(w, 11) = WmPart(kind, 9) : lgPart(w, 12) = WmPart(kind, 10) : lgPart(w, 13) = WmPart(kind, 11)
        For i = 0 To 7 : LegsW w, 0, 2 + i, 7 : lgTX(i) = lgPX : lgTY(i) = lgPY : lgTZ(i) = lgPZ : Next
        bossOn = True : bossKind = W_SCORPION : bossHp = 1 : Sfx X_ROAR, x, lgY(w), z, 1.5
    End If
    Return w
End Function

' WalkerX and WalkerZ give the place of one walker, alive or not; WalkerAlive says whether it still walks.
Public Function WalkerX(i As Integer) As Double
    Return lgX(i)
End Function

Public Function WalkerZ(i As Integer) As Double
    Return lgZ(i)
End Function

Public Function WalkerAlive(i As Integer) As Boolean
    Return i >= 0 AndAlso lgOn(i) = 1
End Function

' WalkersShock staggers every walker within r of a point (the nova).
Public Sub WalkersShock(x As Double, z As Double, r As Double)
    Dim w As Integer
    For w = 0 To LGN
        If lgOn(w) <> 1 OrElse Dist3(lgX(w) - x, 0, lgZ(w) - z) > r Then Continue For
        lgShock(w) = Max(lgShock(w), If(lgKind(w) = W_COLOSSUS, 1.2, 2.5))
        If lgKind(w) <> W_COLOSSUS Then mode(w) = 0 : cd(w) = Max(cd(w), 3.0) : LegsKick w, -2.5, RnR(-25, 25)
    Next
End Sub

' HeadW puts a point of the turning head into hx, hy, hz.
Sub HeadW(w As Integer, up As Double, back As Double, x As Double, y As Double, z As Double)
    LegsW w, 0, up, back : Dim a As Double = aimY(w) * D2R : Dim p As Double = aimP(w) * D2R : Dim y2 As Double = y * CosR(p) - z * SinR(p) : Dim z2 As Double = y * SinR(p) + z * CosR(p)
    hx = lgPX + x * CosR(a) + z2 * SinR(a) : hy = lgPY + y2 : hz = lgPZ - x * SinR(a) + z2 * CosR(a)
End Sub

' Fight aims the head, warns by a brightening eye and then fires the kind's volley.
Sub Fight(w As Integer, tx As Double, ty As Double, tz As Double, d As Double)
    Dim k As Integer = lgKind(w) : Dim headY As Double = If(k = W_STRIDER, 0.75, If(k = W_MORTAR, 1.1, 2.6)) : Dim back As Double = If(k = W_STRIDER, -1.45, If(k = W_MORTAR, 0.2, -2.6))
    LegsW w, 0, headY, back : Dim px As Double = lgPX : Dim py As Double = lgPY : Dim pz As Double = lgPZ : Dim dx As Double = tx - px : Dim dz As Double = tz - pz : Dim want As Double = YawTo(dx, dz)
    aimY(w) = Wrap(aimY(w) + Clamp(Wrap(want - aimY(w)) * 5, -110, 110) * dt) : aimP(w) = Ease(aimP(w), If(k = W_MORTAR, 0.0, Clamp(AtnR(ty - py, Sqr(dx * dx + dz * dz)) * R2D, -35, 30)), 6)
    Dim chg As Double = 0 : cd(w) -= dt
    If mode(w) = 0 Then
        If cd(w) <= 0 AndAlso lgHideT(w) <= 0 AndAlso d < If(k = W_MORTAR, 210, 130) AndAlso Abs(Wrap(want - aimY(w))) < 20 Then
            mode(w) = 1 : tm(w) = 0 : shot(w) = 0 : Sfx X_BEAM, px, py, pz, If(k = W_GUARD, 1.0, 0.6)
        End If
    Else
        tm(w) += dt : chg = Min(1.0, tm(w) / 0.7)
        If tm(w) > 0.7 + shot(w) * If(k = W_STRIDER, 0.12, If(k = W_MORTAR, 0.7, 0.24)) Then
            Dim s As Double = (shot(w) Mod 2) * 2 - 1
            If k = W_STRIDER Then
                HeadW w, headY, back, s * 0.82, 0.06, -2.1 : LegsFire 0, hx, hy, hz, 110, 4, 2 : Sfx X_GUN, hx, hy, hz, 0.6
            ElseIf k = W_MORTAR Then
                HeadW w, headY, back, 0, 3.3, -1.75 : LegsFire 2, hx, hy, hz, 36, 18, 6 : Sfx X_PLASMA, hx, hy, hz, 1.4 : LegsKick w, -2.2, 14 : Puff hx, hy, hz, 1.8, 1.2, 0.3
            Else
                HeadW w, headY, back, s * 2.15, 0.2, -3.2 : LegsFire 1, hx, hy, hz, 55, 10, 3.5 : Sfx X_PLASMA, hx, hy, hz, 1 : LegsKick w, -0.3, 2.5
            End If
            shot(w) += 1
            If shot(w) >= If(k = W_STRIDER, 6, If(k = W_MORTAR, 2, 5)) Then
                mode(w) = 0 : cd(w) = If(k = W_STRIDER, RnR(2, 3), If(k = W_MORTAR, 5.0, 3.6)) * (1.3 - hard * 0.2)
                If k = W_STRIDER AndAlso Rn() < 0.45 Then LegsHide w
            End If
        End If
    End If
    Eye w, 3.0 + chg * 8
    ' the guard stamps when the tank comes close
    If k = W_GUARD Then
        vent(w) -= dt
        If d < 22 AndAlso vent(w) <= 0 Then vent(w) = 5 : LegsStomp w, If(Wrap(want - lgYaw(w)) > 0, 0, 1) : Sfx X_ROAR, lgX(w), lgY(w), lgZ(w), 1
        Dim i As Integer
        For i = 0 To 1
            If vent(w) > 3 AndAlso (lgLand(w) And (1 << i)) <> 0 Then
                Ring lgFX(w, i), lgFY(w, i) + 0.6, lgFZ(w, i), 24, 0.7, G_ORANGE
                If Dist3(lgFX(w, i) - plX, 0, lgFZ(w, i) - plZ) < 22 Then HurtPlayer 25, lgFX(w, i), lgFZ(w, i)
                vent(w) = 3
            End If
        Next
    End If
End Sub

Sub Eye(w As Integer, v As Double)
    If Abs(v - glow(w)) < 0.25 Then Exit Sub
    glow(w) = v : EntityEmissive lgPart(w, 3), RGB(255, 255, 255), v
End Sub

' Sting runs the scorpion's three attacks; after each the back vents stand open.
Sub Sting(w As Integer, d As Double)
    Dim s, gx, gz, gy, l As Double : Dim i As Integer : cd(w) -= dt : vent(w) -= dt : aimY(w) = Wrap(aimY(w) + Clamp(Wrap(YawTo(plX - lgX(w), plZ - lgZ(w)) - aimY(w)) * 3, -60, 60) * dt)
    Eye w, 3.0 + If(mode(w) > 0, Min(8.0, tm(w) * 7), 0.0)
    If mode(w) = 0 Then
        If cd(w) <= 0 AndAlso d < 120 Then
            mode(w) = 1 + (shot(w) Mod 3) : tm(w) = 0 : burn = 0 : shot(w) += 1 : Sfx If(mode(w) = 1, X_BEAM, X_ROAR), lgX(w), lgY(w), lgZ(w), 1.5 : l = 24 / Max(1.0, d)
            sax = plX + (plZ - lgZ(w)) * l : saz = plZ - (plX - lgX(w)) * l : sbx = plX - (plZ - lgZ(w)) * l : sbz = plZ + (plX - lgX(w)) * l
        End If
        Exit Sub
    End If
    tm(w) += dt : Dim done As Boolean = False
    If mode(w) = 1 Then
        If tm(w) < 1.4 Then
            Spark lgTX(7), lgTY(7), lgTZ(7), 3, G_RED : Flash lgTX(7), lgTY(7), lgTZ(7), G_ORANGE, 200 + tm(w) * 600 : Beam lgTX(7), lgTY(7), lgTZ(7), sax, HeightAt(sax, saz), saz, 0.08 + tm(w) * 0.08, G_RED
        Else
            s = (tm(w) - 1.4) / 2.6 : gx = Mix(sax, sbx, s) : gz = Mix(saz, sbz, s) : gy = HeightAt(gx, gz) : Beam lgTX(7), lgTY(7), lgTZ(7), gx, gy, gz, 1.7 + 0.3 * SinR(tm(w) * 40), G_ORANGE
            Beam lgTX(7), lgTY(7), lgTZ(7), gx, gy + 0.1, gz, 0.6, G_WHITE : Flash gx, gy + 2, gz, G_ORANGE, 900 : Spark gx, gy + 0.5, gz, 6, G_ORANGE : burn -= dt
            If burn <= 0 Then burn = 0.13 : Crater gx, gz, 2.6, 0.9 : Puff gx, gy + 1, gz, 2, 1.6, 0.2
            If Dist3(gx - plX, 0, gz - plZ) < 4.5 Then HurtPlayer 35 * dt, lgX(w), lgZ(w)
            done = s >= 1
        End If
    ElseIf mode(w) = 2 Then
        lgCrouch(w) = If(tm(w) < 1.0, 0.6, 0.0)
        If tm(w) >= 1.0 Then
            LegsDrive w, -SinR(lgYaw(w) * D2R) * 19, -CosR(lgYaw(w) * D2R) * 19, YawTo(plX - lgX(w), plZ - lgZ(w)), 45, 5
            If d < 11 Then HurtPlayer 30, lgX(w), lgZ(w) : done = True
        End If
        done = done OrElse tm(w) > 3.2
    Else
        lgLean(w) = If(tm(w) < 0.9, -10.0, 8.0) : HeadW w, 0, -6.5, 0, -0.5, -7 : gy = HeightAt(hx, hz)
        If tm(w) < 0.9 Then Puff hx + RnR(-3, 3), gy + 0.5, hz + RnR(-3, 3), 1.5, 0.8, 0.6, RGB(150, 118, 90)
        If tm(w) >= 0.9 AndAlso tm(w) - dt < 0.9 Then
            For i = -2 To 2 : LegsFire 2, hx + i, gy + 3, hz, 30 + i * 3, 14, 14 : Puff hx + i * 1.5, gy + 1, hz, 2.5, 1.5, 0.5, RGB(160, 126, 96) : Next
        End If
        done = tm(w) > 1.8
    End If
    If done Then mode(w) = 0 : cd(w) = 3.5 - hard * 0.5 : vent(w) = 3.5 : lgLean(w) = 0
End Sub

' Damage collects what the hit spheres took and shows where it hurts.
Sub Damage(w As Integer)
    Dim i, t As Integer : Dim d As Double
    For i = 0 To 1
        t = If(i = 0, tgB(w), tgW(w)) : d = TargetHurt(t)
        If d <= 0 Then Continue For
        lgHp(w) -= d : Spark tgX(t), tgY(t), tgZ(t), If(i = 1, 14, 6), If(i = 1, G_AMBER, G_WHITE) : Flash tgX(t), tgY(t), tgZ(t), G_ORANGE, 120 + i * 400 : LegsKick w, -d * 0.004, RnR(-1, 1) * d * 0.06
    Next
    For i = 0 To 1
        t = If(i = 0, tgA(w), tgA2(w))
        If TargetHurt(t) > 0 Then Spark tgX(t), tgY(t), tgZ(t), 5, G_CYAN
    Next
    If lgHp(w) < lgHpMax(w) * 0.5 AndAlso Rn() < dt * (14 - 10 * lgHp(w) / lgHpMax(w)) Then Puff lgX(w) + RnR(-2, 2), lgY(w) + 1.5, lgZ(w) + RnR(-2, 2), 1.4, 2.2, 0.12
    If lgKind(w) = W_SCORPION Then bossHp = Max(0.0, lgHp(w) / lgHpMax(w))
End Sub

' Die gives the legs up: the body falls, slides and tilts, explodes and burns.
Sub Die(w As Integer)
    Dim k As Integer = lgKind(w) : lgOn(w) = 2 : tm(w) = 0 : wkN -= 1 : FreeTargets w : lgWay(w) = If(Rn() < 0.5, -1, 1) : Boom lgX(w), lgY(w) + 1, lgZ(w), If(k = W_SCORPION, 8, 4)
    Reward If(k = W_STRIDER, 150, If(k = W_MORTAR, 300, If(k = W_GUARD, 900, 3000))), If(k = W_STRIDER, 12, If(k = W_MORTAR, 18, If(k = W_GUARD, 60, 250))) : kWalker += 1
    If k = W_SCORPION Then bossOn = False : bossHp = 0 : slowT = 1.8
End Sub

Sub Wreck(w As Integer)
    Dim k As Integer = lgKind(w) : tm(w) += dt : Dim ground As Double = HeightAt(lgX(w), lgZ(w)) + rgStand(k) * 0.2
    If tm(w) < 2.5 Then
        lgY(w) = Max(ground, lgY(w) - tm(w) * rgStand(k) * 1.6 * dt) : lgRoll(w) = Ease(lgRoll(w), lgWay(w) * 24.0, 2.5) : lgPitch(w) = Ease(lgPitch(w), -13, 2.5)
        lgX(w) += lgVX(w) * dt : lgZ(w) += lgVZ(w) * dt : lgVX(w) = Ease(lgVX(w), 0, 2) : lgVZ(w) = Ease(lgVZ(w), 0, 2)
    End If
    If tm(w) >= 0.9 AndAlso tm(w) - dt < 0.9 Then
        Boom lgX(w), lgY(w), lgZ(w), If(k = W_SCORPION, 18, If(k = W_GUARD, 13, 9)) : Crater lgX(w), lgZ(w), rgRX(k) * 1.1, rgStand(k) * 0.2 : HideEntity lgPart(w, 1) : HideEntity lgPart(w, 3)
        If k = W_SCORPION Then HideEntity lgPart(w, 11)
    End If
    If tm(w) > 1 AndAlso Rn() < dt * 5 Then
        Puff lgX(w) + RnR(-1.5, 1.5), lgY(w) + 1, lgZ(w) + RnR(-1.5, 1.5), 1.5 + rgStand(k) * 0.15, 3.5, 0.06 : Spark lgX(w) + RnR(-2, 2), lgY(w) + 0.5, lgZ(w) + RnR(-2, 2), 4, G_ORANGE
        Flash lgX(w), lgY(w) + 2, lgZ(w), G_ORANGE, 160
    End If
    If tm(w) > 14 Then Remove w
End Sub

' Show places body, head, hit spheres and legs.
Sub Show(w As Integer)
    Dim k As Integer = lgKind(w) : Dim i As Integer : LegsDraw w : LegsPlace w, lgPart(w, 0), 0, 0, 0 : LegsPlace w, lgPart(w, 1), 0, 0, 0
    Dim up As Double = If(k = W_STRIDER, 0.75, If(k = W_MORTAR, 1.1, If(k = W_GUARD, 2.6, 0.0))) : Dim back As Double = If(k = W_STRIDER, -1.45, If(k = W_MORTAR, 0.2, If(k = W_GUARD, -2.6, -6.5)))
    LegsW w, 0, up, back
    For i = 2 To 3 : PositionEntity lgPart(w, i), lgPX, lgPY, lgPZ : RotateEntity lgPart(w, i), aimP(w) + If(lgOn(w) = 1, 0.0, -15.0), aimY(w), lgRoll(w) : Next
    LegsW w, 0, 0, 0 : TargetAt tgB(w), lgPX, lgPY, lgPZ, If(k = W_STRIDER, 1.9, If(k = W_MORTAR, 2.8, If(k = W_GUARD, 3.4, 4.0)))
    If k = W_GUARD Then
        LegsW w, 0, 0.35, 4.6 : TargetAt tgW(w), lgPX, lgPY, lgPZ, 1.5 : LegsW w, -2.1, -1.2, -4.8 : TargetAt tgA(w), lgPX, lgPY, lgPZ, 2.2 : LegsW w, 2.1, -1.2, -4.8 : TargetAt tgA2(w), lgPX, lgPY, lgPZ, 2.2
    ElseIf k = W_SCORPION Then
        LegsTail w, If(mode(w) = 1, Min(1.0, tm(w)), 0.0), lgOn(w) <> 1 : LegsPlace w, lgPart(w, 12), 0, 0, 0 : LegsPlace w, lgPart(w, 13), 0, 0, 0
        ' the weak point is the tail joint, and the back as well while the vents stand open
        If vent(w) > 0 AndAlso lgOn(w) = 1 Then
            ShowEntity lgPart(w, 12) : ShowEntity lgPart(w, 13) : LegsW w, 0, 2.0, 0 : TargetAt tgW(w), lgPX, lgPY, lgPZ, 3.0
        Else
            HideEntity lgPart(w, 12) : HideEntity lgPart(w, 13) : TargetAt tgW(w), lgTX(1), lgTY(1), lgTZ(1), 1.8
        End If
    End If
End Sub

Public Sub WalkersStep()
    Dim w, k As Integer : Dim tx, tz, ty, dx, dz, d As Double : Dim atGoal As Boolean
    For w = 0 To LGN
        If lgOn(w) = 0 Then Continue For
        k = lgKind(w)
        If k = W_COLOSSUS Then
            If lgOn(w) = 1 Then
                LegsStep w : LegsDraw w : BossStep w : BossDraw w : heat = Max(heat, 0.95)
                If bossHp <= 0 Then lgOn(w) = 2 : wkN -= 1 : kWalker += 1 : Reward 10000, 800
            ElseIf lgOn(w) = 2 Then
                LegsStep w : LegsDraw w
                If BossDie(w) Then lgOn(w) = 3
            Else
                If Rn() < dt * 4 Then Puff lgX(w) + RnR(-12, 12), lgY(w) + 4, lgZ(w) + RnR(-12, 12), 5, 6, 0.06
            End If
            Continue For
        End If
        If lgOn(w) = 2 Then
            Wreck w
            If lgOn(w) <> 0 Then Show w
            Continue For
        End If
        tx = plX : ty = plY + 1 : tz = plZ : atGoal = False
        If lgGX(w) < 9000 AndAlso Dist3(plX - lgX(w), 0, plZ - lgZ(w)) > 90 Then tx = lgGX(w) : tz = lgGZ(w) : ty = HeightAt(tx, tz) + 3 : atGoal = Dist3(tx - lgX(w), 0, tz - lgZ(w)) < 28
        dx = tx - lgX(w) : dz = tz - lgZ(w) : d = Max(1.0, Sqr(dx * dx + dz * dz)) : LegsStep w
        If lgShock(w) > 0 Then
            lgShock(w) -= dt : lgCrouch(w) = 0.35 : LegsDrive w, 0, 0, lgYaw(w), 0, 4
            If Rn() < dt * 18 Then Spark lgX(w) + RnR(-3, 3), lgY(w) + RnR(-1, 2), lgZ(w) + RnR(-3, 3), 5, G_CYAN
        Else
            If k <> W_SCORPION Then lgCrouch(w) = Ease(lgCrouch(w), If(lgHideT(w) > 0, 0.55, 0.0), 4)
            If k <> W_SCORPION OrElse mode(w) <> 2 Then LegsSteer w, dx, dz, d, atGoal
            If k = W_SCORPION Then Sting w, d Else Fight w, tx, ty, tz, d
        End If
        If d < 130 Then heat = Max(heat, If(k = W_SCORPION, 0.95, 0.6))
        Damage w
        If lgHp(w) <= 0 Then Die w
        Show w
    Next
End Sub
