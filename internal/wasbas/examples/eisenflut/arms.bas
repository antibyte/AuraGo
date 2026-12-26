' EISENFLUT - arms.bas (owner: combat): the tank's gun, rail cannon, missiles and nova.
' Damage goes to the target table; drones are destroyed through the swarm, which keeps its own score.
Import state
Import maths
Import terrain
Import fx
Import sfx
Import swarm
Import walkers

' A gun round or a missile; tg and gen name the hunted target slot (-1: a fixed point gx, gy, gz).
Type Shell
    x As Double
    y As Double
    z As Double
    vx As Double
    vy As Double
    vz As Double
    gx As Double
    gy As Double
    gz As Double
    a As Double
    wait As Double
    tg As Integer
    gen As Integer
    trail As Double
End Type
Public Dim amSpin, amKick, amRail As Double ' barrel angle and recoil of the guns and the cannon, for the model
Public Dim amShots As Integer ' rounds fired; even and odd choose the gun
Dim rnd(63), mis(31), lk(15) As Shell
Dim nRnd, nMis, lastKills, clumps As Integer
Dim amX, amY, amZ, fireT, lockT, railT, novaT, spinV, rx0, ry0, rz0, rx1, ry1, rz1 As Double
Dim hot, held As Boolean

' Full weapons at the start of a mission.
Public Sub ArmsReset()
    wpHeat = 0 : wpCannon = 1 : wpMissile = 1 : wpNova = 0 : lockN = 0 : nRnd = 0 : nMis = 0 : railT = 0 : novaT = 0 : hot = False : held = False : lastKills = kDrone + 25 * kWalker
End Sub

' Damage to a target slot: armour deflects, weak points take double.
Sub Hit(i As Integer, d As Double, x As Double, y As Double, z As Double)
    If tgKind(i) = T_ARMOR Then
        Spark x, y, z, 7, G_WHITE
        Exit Sub
    End If
    If tgKind(i) = T_WEAK Then d *= 2
    tgDmg(i) += d : nHit += 1 : Spark x, y, z, 5, G_AMBER
End Sub

' The first target sphere that the segment from 1 towards direction d of length l meets, its distance in prD.
Function Meet(x As Double, y As Double, z As Double, dx As Double, dy As Double, dz As Double, l As Double, grow As Double) As Integer
    Dim i, best As Integer
    Dim t, m, r As Double
    best = -1 : prD = l
    For i = 0 To TGMAX
        If tgKind(i) <> 0 Then
            r = tgR(i) + grow : t = Clamp((tgX(i) - x) * dx + (tgY(i) - y) * dy + (tgZ(i) - z) * dz, 0, l)
            m = (x + dx * t - tgX(i)) * (x + dx * t - tgX(i)) + (y + dy * t - tgY(i)) * (y + dy * t - tgY(i)) + (z + dz * t - tgZ(i)) * (z + dz * t - tgZ(i))
            If m < r * r AndAlso t <= prD Then best = i : prD = t
        End If
    Next
    Return best
End Function

' One gun round, bent onto a target that lies within two degrees of the crosshair.
Sub FireRound(x As Double, y As Double, z As Double)
    Dim dx, dy, dz, l, ex, ey, ez, el, best, c As Double
    Dim i As Integer
    dx = aimX - x : dy = aimY - y : dz = aimZ - z : l = 1 / Max(0.1, Dist3(dx, dy, dz)) : dx *= l : dy *= l : dz *= l : best = 0.99939
    For i = 0 To TGMAX
        If tgKind(i) <> 0 AndAlso tgKind(i) <> T_ARMOR Then
            ex = tgX(i) - x : ey = tgY(i) - y : ez = tgZ(i) - z : el = 1 / Max(0.1, Dist3(ex, ey, ez)) : c = (ex * dx + ey * dy + ez * dz) * el
            If c > best Then best = c : l = el : amX = ex : amY = ey : amZ = ez
        End If
    Next
    If best > 0.99939 Then dx = amX * l : dy = amY * l : dz = amZ * l
    amShots += 1 : nShot += 1 : Flash x, y, z, G_AMBER, 90 : FxOrb x + dx * 0.5, y + dy * 0.5, z + dz * 0.5, RnR(0.5, 0.8), G_AMBER
    For i = 1 To 3 : Beam x, y, z, x + dx * 2.4 + RnR(-0.9, 0.9), y + dy * 2.4 + RnR(-0.6, 0.6), z + dz * 2.4 + RnR(-0.9, 0.9), 0.2, G_ORANGE : Next
    Sfx X_GUN, x, y, z
    If nRnd > 63 Then Exit Sub
    rnd(nRnd).x = x : rnd(nRnd).y = y : rnd(nRnd).z = z : rnd(nRnd).a = 0
    rnd(nRnd).vx = (dx + RnR(-0.004, 0.004)) * 230 : rnd(nRnd).vy = (dy + RnR(-0.003, 0.003)) * 230 : rnd(nRnd).vz = (dz + RnR(-0.004, 0.004)) * 230 : nRnd += 1
End Sub

' Rounds fly, burst among drones, hit targets or kick up the ground.
Sub StepRounds()
    Dim i, t As Integer
    Dim dx, dy, dz, l, x, y, z, g As Double
    Dim gone As Boolean
    For i = nRnd - 1 To 0 Step -1
        l = 230 * dt : dx = rnd(i).vx / 230 : dy = rnd(i).vy / 230 : dz = rnd(i).vz / 230 : x = rnd(i).x : y = rnd(i).y : z = rnd(i).z : rnd(i).a += dt : gone = rnd(i).a > 1.5 : t = Meet(x, y, z, dx, dy, dz, l, 0.3)
        If SwarmHit(x, y, z, x + dx * prD, y + dy * prD, z + dz * prD, 1.8) >= 0 Then
            nHit += 1 : FxOrb swHX, swHY, swHZ, 1.1, G_ORANGE : SwarmBlast swHX, swHY, swHZ, 3.0 : gone = True
        ElseIf t >= 0 Then
            Hit t, 9 * (1 + 0.25 * up(2)), x + dx * prD, y + dy * prD, z + dz * prD : gone = True
        Else
            x += dx * l : y += dy * l : z += dz * l : g = HeightAt(x, z)
            If y < g Then Spark x, g + 0.2, z, 4, G_AMBER : FxSmoke x, g + 0.3, z, RnR(-1, 1), RnR(2, 4), RnR(-1, 1), 0.3, 1.5, 0.7, FxDust() : gone = True
        End If
        rnd(i).x = x : rnd(i).y = y : rnd(i).z = z
        If gone Then
            nRnd -= 1 : rnd(i) = rnd(nRnd)
        Else
            ' Wider far away, so the stream stays readable when seen from behind.
            l = Min(22.0, rnd(i).a * 230) : g = 0.3 + Dist3(x - camX, y - camY, z - camZ) * 0.006 : Beam x - dx * l, y - dy * l, z - dz * l, x, y, z, g, G_AMBER : FxOrb x, y, z, g * 0.9, G_ORANGE
        End If
    Next
End Sub

' The rail cannon: an instant beam that pierces the swarm and ends in a heavy blast.
Sub FireCannon(x As Double, y As Double, z As Double)
    Dim dx, dy, dz, l, s, dmg As Double
    Dim i, t As Integer
    dx = aimX - x : dy = aimY - y : dz = aimZ - z : l = 1 / Max(0.1, Dist3(dx, dy, dz)) : dx *= l : dy *= l : dz *= l : l = RayGround(x, y, z, dx, dy, dz, 600)
    If l < 0 Then l = 600
    t = Meet(x, y, z, dx, dy, dz, l, 0.6) : l = prD : rx0 = x : ry0 = y : rz0 = z : rx1 = x + dx * l : ry1 = y + dy * l : rz1 = z + dz * l : dmg = 160 * (1 + 0.25 * up(3))
    If t >= 0 Then Hit t, dmg, rx1, ry1, rz1
    For i = 0 To TGMAX
        If i <> t AndAlso tgKind(i) <> 0 AndAlso tgKind(i) <> T_ARMOR AndAlso Dist3(tgX(i) - rx1, tgY(i) - ry1, tgZ(i) - rz1) < 7 + tgR(i) Then tgDmg(i) += dmg * 0.4
    Next
    s = 14
    Do While s < l
        SwarmBlast x + dx * s, y + dy * s, z + dz * s, 3.5 : s += 9
    Loop
    SwarmBlast rx1, ry1, rz1, 10 : Boom rx1, ry1 + 1.2, rz1, 8.5
    If ry1 - HeightAt(rx1, rz1) < 4 Then Crater rx1, rz1, 6, 1.8
    Flash x, y, z, G_CYAN, 900 : Spark x, y, z, 24, G_CYAN : Sfx X_CANNON, x, y, z : shake = Max(shake, 0.6) : railT = 0.6 : wpCannon = 0 : amRail = 1 : nShot += 1
End Sub

' The after-glow of the beam: a thinning core and a widening spiral.
Sub DrawRail()
    Dim dx, dy, dz, l, sx, sz, s, f, a, r, px, py, pz, qx, qy, qz As Double
    Dim i, n As Integer
    railT -= dt : f = Clamp(railT / 0.6, 0, 1) : dx = rx1 - rx0 : dy = ry1 - ry0 : dz = rz1 - rz0 : l = Dist3(dx, dy, dz) + 0.01 : Beam rx0, ry0, rz0, rx1, ry1, rz1, 0.08 + 1.1 * f * f * f, G_CYAN
    If f > 0.55 Then Beam rx0, ry0, rz0, rx1, ry1, rz1, 0.6 * (f - 0.55) * 2, G_WHITE
    ' sx, sz is level and across the beam.
    s = 1 / Sqr(dx * dx + dz * dz + 0.01) : sx = -dz * s : sz = dx * s : n = CInt(Min(150.0, l / 0.8))
    For i = 0 To n
        s = CDbl(i) / Max(1, n) : a = i * 0.75 + rt * 9 : r = (0.35 + (1 - f) * 1.5) * Min(1.0, s * 8 + 0.2)
        qx = rx0 + dx * s + sx * CosR(a) * r : qy = ry0 + dy * s + SinR(a) * r : qz = rz0 + dz * s + sz * CosR(a) * r
        If i > 0 Then Beam px, py, pz, qx, qy, qz, 0.26 * f, G_BLUE
        px = qx : py = qy : pz = qz
    Next
    If f > 0.6 Then FxOrb rx0, ry0, rz0, (f - 0.6) * 3.5, G_CYAN
    If f > 0.45 Then FxOrb rx1, ry1 + 2, rz1, (f - 0.45) * 9, G_CYAN
End Sub

' Locks the next enemy near the crosshair, weak points first, then dense swarm groups.
Sub LockNext()
    Dim i, j, best As Integer
    Dim s, m As Double
    Dim used As Boolean
    best = -1 : m = 330
    For i = 0 To TGMAX
        If tgKind(i) <> 0 AndAlso tgKind(i) <> T_ARMOR Then
            used = False
            For j = 0 To lockN - 1
                If lk(j).tg = i Then used = True
            Next
            Project tgX(i), tgY(i), tgZ(i) : s = Sqr((prX - curX) * (prX - curX) + (prY - curY) * (prY - curY)) - If(tgKind(i) = T_WEAK, 250, 0)
            If Not used AndAlso prD > 0 AndAlso s < m Then m = s : best = i
        End If
    Next
    If best >= 0 Then
        lk(lockN).tg = best : lk(lockN).gen = tgGen(best)
    ElseIf SwarmClump(clumps, 260) Then
        lk(lockN).tg = -1 : lk(lockN).gx = swHX : lk(lockN).gy = swHY : lk(lockN).gz = swHZ : clumps += 1
    Else
        Exit Sub
    End If
    lockN += 1 : Sfx X_LOCK, plX, plY, plZ
End Sub

' Releases one missile per lock (four at the crosshair without any), fanned out from both boxes.
Sub Salvo()
    Dim i, n As Integer
    Dim side, sy, cy As Double
    n = If(lockN = 0, 4, lockN) : sy = SinR(plYaw * D2R) : cy = CosR(plYaw * D2R)
    For i = 0 To n - 1
        If nMis > 31 Then Exit For
        If lockN = 0 Then
            mis(nMis).tg = -1 : mis(nMis).gx = aimX + RnR(-4, 4) : mis(nMis).gy = aimY : mis(nMis).gz = aimZ + RnR(-4, 4)
        Else
            mis(nMis) = lk(i)
        End If
        side = If(i Mod 2 = 0, -1.0, 1.0) : mis(nMis).x = plX + cy * side * 1.3 : mis(nMis).y = plY + 1.5 : mis(nMis).z = plZ - sy * side * 1.3
        mis(nMis).vx = cy * side * RnR(8, 22) - sy * RnR(4, 14) : mis(nMis).vy = RnR(12, 27) : mis(nMis).vz = -sy * side * RnR(8, 22) - cy * RnR(4, 14)
        mis(nMis).a = 0 : mis(nMis).wait = i * 0.055 : mis(nMis).trail = 0 : nMis += 1
    Next
    lockN = 0 : wpMissile = 0 : nShot += n
End Sub

' Missiles steer in ever tighter curves, pick a new enemy when theirs dies, and trail smoke.
Sub StepMissiles()
    Dim i, j, t As Integer
    Dim dx, dy, dz, l, s, k, best, m As Double
    For i = nMis - 1 To 0 Step -1
        If mis(i).wait > 0 Then
            mis(i).wait -= dt
            If mis(i).wait <= 0 Then Sfx X_MISSILE, mis(i).x, mis(i).y, mis(i).z
            Continue For
        End If
        mis(i).a += dt : t = mis(i).tg
        If t >= 0 AndAlso (tgKind(t) = 0 OrElse tgGen(t) <> mis(i).gen) Then
            t = -1 : best = 90
            For j = 0 To TGMAX
                If tgKind(j) <> 0 AndAlso tgKind(j) <> T_ARMOR Then
                    m = Dist3(tgX(j) - mis(i).x, tgY(j) - mis(i).y, tgZ(j) - mis(i).z)
                    If m < best Then best = m : t = j
                End If
            Next
            mis(i).tg = t
            If t >= 0 Then mis(i).gen = tgGen(t)
        End If
        If t >= 0 Then mis(i).gx = tgX(t) : mis(i).gy = tgY(t) : mis(i).gz = tgZ(t)
        dx = mis(i).gx - mis(i).x : dy = mis(i).gy - mis(i).y : dz = mis(i).gz - mis(i).z : l = Max(0.1, Dist3(dx, dy, dz)) : s = Min(105.0, 24 + mis(i).a * 75) / l
        k = Min(1.0, dt * (0.6 + mis(i).a * mis(i).a * 14)) : mis(i).vx += (dx * s - mis(i).vx) * k : mis(i).vy += (dy * s - mis(i).vy) * k : mis(i).vz += (dz * s - mis(i).vz) * k
        mis(i).x += mis(i).vx * dt : mis(i).y += mis(i).vy * dt : mis(i).z += mis(i).vz * dt : s = 1 / Max(0.1, Dist3(mis(i).vx, mis(i).vy, mis(i).vz)) : dx = mis(i).vx * s : dy = mis(i).vy * s : dz = mis(i).vz * s
        Beam mis(i).x - dx * 0.9, mis(i).y - dy * 0.9, mis(i).z - dz * 0.9, mis(i).x + dx * 0.3, mis(i).y + dy * 0.3, mis(i).z + dz * 0.3, 0.16, G_WHITE
        Beam mis(i).x - dx * 3.5, mis(i).y - dy * 3.5, mis(i).z - dz * 3.5, mis(i).x - dx * 0.8, mis(i).y - dy * 0.8, mis(i).z - dz * 0.8, 0.28, G_ORANGE
        FxOrb mis(i).x - dx, mis(i).y - dy, mis(i).z - dz, RnR(0.2, 0.32), G_ORANGE : mis(i).trail += dt
        If mis(i).trail > 0.03 Then
            mis(i).trail = 0 : FxSmoke mis(i).x - dx * 1.6, mis(i).y - dy * 1.6, mis(i).z - dz * 1.6, RnR(-0.5, 0.5), RnR(-0.3, 0.7), RnR(-0.5, 0.5), 0.22, RnR(0.8, 1.2), RnR(0.7, 1.1), RGB(196, 190, 184)
        End If
        If l < 2.2 OrElse l < Dist3(mis(i).vx, mis(i).vy, mis(i).vz) * dt OrElse mis(i).a > 5 OrElse mis(i).y < HeightAt(mis(i).x, mis(i).z) Then
            If t >= 0 AndAlso l < 3 + tgR(t) * 2 Then Hit t, 70 * (1 + 0.2 * up(4)), mis(i).x, mis(i).y, mis(i).z
            SwarmBlast mis(i).x, mis(i).y, mis(i).z, 8 : Boom mis(i).x, mis(i).y, mis(i).z, 3.8 : nMis -= 1 : mis(i) = mis(nMis)
        End If
    Next
End Sub

' The nova front: a growing dome of light that wipes out the drones it passes.
Sub StepNova()
    Dim r, f, a, b, px, py, pz, qx, qy, qz As Double
    Dim i, j As Integer
    novaT += rdt : f = novaT / 1.3 : r = 80 * Min(1.0, novaT / 0.6) : SwarmBlast plX, plY, plZ, r
    ' Three rings of light stacked into a wall that runs outwards.
    For j = 1 To 3
        b = Sqr(1 - j * j * 0.06)
        For i = 0 To 36
            a = i * 0.17453 + j
            qx = plX + CosR(a) * r * b : qz = plZ + SinR(a) * r * b : qy = HeightAt(qx, qz) + j * j * 1.1 * Min(1.0, novaT * 4)
            If i > 0 Then Beam px, py, pz, qx, qy, qz, (0.9 - j * 0.2) * (1 - f), If(j = 1, G_WHITE, If(j = 2, G_CYAN, G_BLUE))
            px = qx : py = qy : pz = qz
        Next
    Next
    For i = 0 To 2
        a = Rn() * 6.3 : px = plX + CosR(a) * r : pz = plZ + SinR(a) * r : FxSmoke px, HeightAt(px, pz) + 1, pz, CosR(a) * 14, RnR(2, 6), SinR(a) * 14, 0.8, 3.2, 1.0, FxDust()
        Spark px, HeightAt(px, pz) + 1, pz, 3, G_CYAN
    Next
    If novaT < 0.2 Then FxOrb plX, plY + 1, plZ, 2 + novaT * 16, G_CYAN
    WorldExposure expoBase + 0.35 * Max(0.0, 1 - novaT * 4)
    If novaT >= 1.3 Then novaT = 0
End Sub

' ArmsStep fires from the muzzles at mx, my, mz (cannon) and gx, gy, gz (gun) towards aimX, aimY, aimZ.
Public Sub ArmsStep(gun As Boolean, cannon As Boolean, missile As Boolean, nova As Boolean, mx As Double, my As Double, mz As Double, gx As Double, gy As Double, gz As Double)
    Dim i, kills As Integer
    ' Gun: fifteen rounds a second until it overheats, then it has to cool down.
    fireT = Max(0.0, fireT - dt)
    If gun AndAlso Not hot AndAlso fireT <= 0 Then
        FireRound gx, gy, gz : fireT += 1.0 / 15 : wpHeat += 0.022 * (1 - 0.15 * up(2))
        If wpHeat >= 1 Then wpHeat = 1 : hot = True
    End If
    If Not gun OrElse hot Then wpHeat = Max(0.0, wpHeat - 0.45 * dt)
    If wpHeat < 0.3 Then hot = False
    spinV = Ease(spinV, If(gun AndAlso Not hot, 1500.0, 0.0), 6) : amSpin = Wrap(amSpin + spinV * dt) : amKick = If(fireT > 0.03, 1.0, amKick * 0.6) : amRail = Max(0.0, amRail - dt * 2.2)
    wpCannon = Min(1.0, wpCannon + dt / (1.6 - 0.18 * up(3)))
    If cannon AndAlso wpCannon >= 1 Then FireCannon mx, my, mz
    ' Missiles: hold to lock, let go to fire.
    wpMissile = Min(1.0, wpMissile + dt / (8 - up(4)))
    If missile AndAlso wpMissile >= 1 Then
        If Not held Then lockT = 0 : lockN = 0 : clumps = 0
        held = True : lockT += rdt
        If lockT > 0.09 AndAlso lockN < 10 + 2 * up(4) Then lockT = 0 : LockNext
    ElseIf held Then
        held = False
        If plAlive Then Salvo Else lockN = 0
    End If
    For i = 0 To lockN - 1
        If lk(i).tg >= 0 AndAlso tgKind(lk(i).tg) <> 0 Then lk(i).gx = tgX(lk(i).tg) : lk(i).gy = tgY(lk(i).tg) : lk(i).gz = tgZ(lk(i).tg)
        lockX(i) = lk(i).gx : lockY(i) = lk(i).gy : lockZ(i) = lk(i).gz
    Next
    ' Nova: charged by kills, but not by its own.
    kills = kDrone + 25 * kWalker : If novaT <= 0 Then wpNova = Clamp(wpNova + (kills - lastKills) / 260.0, 0, 1)
    lastKills = kills
    If nova AndAlso wpNova >= 1 Then
        wpNova = 0 : novaT = 0.001 : slowT = 0.6 : shake = 1 : Ring plX, plY - 0.8, plZ, 80, 1.5, G_CYAN : Ring plX, plY - 0.6, plZ, 58, 1.2, G_WHITE
        Ring plX, plY - 0.4, plZ, 40, 0.9, G_BLUE : Flash plX, plY + 6, plZ, G_CYAN, 2200
        WalkersShock plX, plZ, 90 : Sfx X_NOVA, plX, plY, plZ
    End If
    StepRounds : StepMissiles
    If railT > 0 Then DrawRail
    If novaT > 0 Then StepNova
End Sub
