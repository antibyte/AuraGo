' EISENFLUT - tank.bas (owner: combat): HABICHT's controls, hover physics, damage and the camera.
' The crosshair is the mouse pointer: the tank turns towards it, the camera pitches with it and nothing lags.
Import state
Import maths
Import kit
Import terrain
Import fx
Import sfx
Import swarm
Import arms
Import tankmodel

Dim velY, camH, camLift, camPitch, lastHit, deadT, dustT, turYaw, gunPit, hullP, hullR, accF, accR, boostK As Double
Dim lastMX, lastMY, hopHeld As Integer
Dim grounded As Boolean

' Builds the model.
Public Sub TankInit()
    TmBuild
End Sub

' TankPlace sets the tank down for a mission with the upgrades of up().
Public Sub TankPlace(x As Double, z As Double, yaw As Double)
    plX = x : plZ = z : plYaw = yaw : plY = HeightAt(x, z) + 1.7 : plVX = 0 : plVY = 0 : plVZ = 0 : velY = 0 : plSpeed = 0 : plHullMax = 100 + 25 * up(0) : plHull = plHullMax
    plShieldMax = 60 + 20 * up(1) : plShield = plShieldMax : plEnergy = 100 : plAlive = True : plDmg = 0 : hurtT = 0 : deadT = 0 : lastHit = -10 : camH = plY : camLift = 0 : camPitch = 0 : turYaw = 0 : gunPit = 0 : boostK = 0
    curX = SW / 2 : curY = SH * 0.46 : TmShow True
End Sub

' A stick with a dead zone.
Function Stick(a As Integer) As Double
    If JoyCount = 0 Then Return 0
    Dim v As Double = JoyAxis(a)
    Return If(Abs(v) < 0.16, 0.0, v)
End Function

' Pad button b of the first pad.
Function Pad(b As Integer) As Boolean
    Return JoyCount > 0 AndAlso JoyDown(b)
End Function

' Mouse sets the crosshair when it moves; arrow keys and the right stick push it.
Sub Crosshair()
    Dim sx, sy As Double
    If MouseX <> lastMX OrElse MouseY <> lastMY Then lastMX = MouseX : lastMY = MouseY : curX = lastMX : curY = lastMY
    sx = Stick(2) + If(KeyDown(KEY_RIGHT), 1, 0) - If(KeyDown(KEY_LEFT), 1, 0) : sy = Stick(3) + If(KeyDown(KEY_DOWN), 1, 0) - If(KeyDown(KEY_UP), 1, 0)
    If flipY Then sy = -sy
    curX = Clamp(curX + sx * 620 * aimSpeed * rdt, 40, SW - 40) : curY = Clamp(curY + sy * 480 * aimSpeed * rdt, 60, SH - 110)
End Sub

' Takes the waiting damage: shield first, then hull; the death of the tank starts here.
Sub Damage()
    Dim d, x, z, l As Double
    Dim c As Integer
    If plDmg > 0 AndAlso plAlive Then
        d = Min(plShield, plDmg) : c = If(d > 0, G_CYAN, G_ORANGE) : plShield -= d : plHull = Max(0.0, plHull - (plDmg - d)) : x = plHitX - plX : z = plHitZ - plZ : l = 2.6 / Max(0.1, Sqr(x * x + z * z))
        Spark plX + x * l, plY + 0.6, plZ + z * l, 14, c : Flash plX, plY + 2, plZ, c, 250 : Sfx If(d > 0, X_SHIELD, X_HURT), plX, plY, plZ, Clamp(plDmg / 12, 0.6, 1.6)
        shake = Max(shake, Min(0.8, 0.15 + plDmg * 0.02)) : hurtT = 1 : lastHit = gt
        If plHull <= 0 Then plAlive = False : slowT = 2.2 : deadT = 0 : Boom plX, plY + 0.5, plZ, 11 : Boom plX + 1.5, plY + 1, plZ - 1, 5 : TmShow False
    End If
    plDmg = 0 : hurtT = Max(0.0, hurtT - dt * 1.8)
    If plAlive AndAlso gt - lastHit > 4 Then plShield = Min(plShieldMax, plShield + 15 * dt)
End Sub

' Dust or snow blown out from under the pods, more with speed.
Sub PodDust(above As Double)
    Dim a, x, z, r As Double
    If above > 3.4 Then Exit Sub
    dustT += dt * (1.5 + plSpeed * 1.5 + boostK * 30)
    Do While dustT >= 1
        dustT -= 1 : a = Rn() * 6.3 : r = RnR(2.4, 3.4) : x = plX + CosR(a) * r : z = plZ + SinR(a) * r
        FxSmoke x, HeightAt(x, z) + 0.15, z, CosR(a) * 4 + plVX * 0.25, RnR(0.1, 1.2), SinR(a) * 4 + plVZ * 0.25, 0.2, RnR(0.7, 1.1) + plSpeed * 0.028, RnR(0.5, 1.0), FxDust()
    Loop
End Sub

' Thrust, drag, the height spring over five ground samples, slopes, hop, landing and the border.
Sub Drive()
    Dim fw, sd, sy, cy, fx, fz, rx, rz, g, hf, hb, hl, hr, want, ax, az, r, top, k, ox, oz As Double
    Dim boost, can As Boolean
    can = plControl AndAlso plAlive
    If can Then
        fw = If(KeyDown(KEY_W), 1, 0) - If(KeyDown(KEY_S), 1, 0) - Stick(1) : sd = If(KeyDown(KEY_D), 1, 0) - If(KeyDown(KEY_A), 1, 0) + Stick(0)
        ' Turn rate by the crosshair's distance from the middle, with a dead zone.
        k = (curX - SW / 2) / (SW / 2) : r = Clamp((Abs(k) - 0.07) / 0.75, 0, 1) : plYaw = Wrap(plYaw - Sgn(k) * r * Sqr(r) * 135 * aimSpeed * dt)
    End If
    fw = Clamp(fw, -1, 1) : sd = Clamp(sd, -1, 1) : boost = can AndAlso plEnergy > 1 AndAlso (KeyDown(KEY_SHIFT) OrElse Pad(4)) AndAlso Abs(fw) + Abs(sd) > 0.1
    plEnergy = Clamp(plEnergy + If(boost, -28.0, 16.0) * dt, 0, 100) : boostK = Ease(boostK, If(boost, 1.0, 0.0), 7) : sy = SinR(plYaw * D2R) : cy = CosR(plYaw * D2R) : fx = -sy : fz = -cy : rx = cy : rz = -sy
    top = (1 + 0.08 * up(5)) * (1 + boostK * 0.75) : ax = (fx * fw + rx * sd * 0.85) * 52 * top : az = (fz * fw + rz * sd * 0.85) * 52 * top
    ' Steep ground makes it slide.
    NormalAt plX, plZ
    If nmY < 0.75 Then k = 34 * (1 + (0.75 - nmY) * 14) : ax += nmX * k : az += nmZ * k
    r = Sqr(plX * plX + plZ * plZ)
    If r > 440 Then k = (r - 440) * 3.5 : ax -= plX / r * k : az -= plZ / r * k
    k = 1 / (1 + 2.35 * dt) : ox = plVX : oz = plVZ : plVX = (plVX + ax * dt) * k : plVZ = (plVZ + az * dt) * k : plX += plVX * dt : plZ += plVZ * dt : plSpeed = Sqr(plVX * plVX + plVZ * plVZ)
    accF = Ease(accF, ((plVX - ox) * fx + (plVZ - oz) * fz) / Max(0.001, dt), 6) : accR = Ease(accR, ((plVX - ox) * rx + (plVZ - oz) * rz) / Max(0.001, dt), 6) : g = HeightAt(plX, plZ)
    hf = HeightAt(plX + fx * 3, plZ + fz * 3) : hb = HeightAt(plX - fx * 3, plZ - fz * 3) : hl = HeightAt(plX - rx * 2.4, plZ - rz * 2.4) : hr = HeightAt(plX + rx * 2.4, plZ + rz * 2.4)
    want = Max((g * 2 + hf + hb + hl + hr) / 6, g) + 1.75 + SinR(gt * 2.3) * 0.08
    If can AndAlso (KeyDown(KEY_SPACE) OrElse Pad(0)) Then
        If hopHeld = 0 AndAlso grounded AndAlso plEnergy > 14 Then velY = 11 : plEnergy -= 14 : Sfx X_HOP, plX, plY, plZ
        hopHeld = 1
    Else
        hopHeld = 0
    End If
    k = velY
    If plY < want + 0.7 Then
        ' The cushion: a damped spring, stiffer the deeper it sinks.
        velY += ((want - plY) * If(plY < want, 46.0, 22.0) - velY * 8.5) * dt
        If Not grounded AndAlso k < -7 Then shake = Max(shake, Min(0.6, -k * 0.035)) : Sfx X_STEP, plX, plY, plZ, 0.8 : dustT += 16
        grounded = True
    Else
        velY -= 19 * dt : grounded = False
    End If
    plY += velY * dt : plY = Max(plY, Max(g, Max(hf, hb) - 0.6) + 0.95) : plVY = velY : hullP = Ease(hullP, AtnR(hf - hb, 6) * R2D * 0.85 + Clamp(accF * 0.14, -5, 5) + Clamp(velY * 0.4, -4, 4), 7)
    hullR = Ease(hullR, AtnR(hr - hl, 4.8) * R2D * 0.7 + Clamp(accR * 0.16, -5, 5), 7) : PodDust plY - g : TmAim turYaw, gunPit, -fw * 13 - boostK * 10, -sd * 14
End Sub

' TankStep reads the controls while plControl is True, moves the tank, takes plDmg and calls ArmsStep.
Public Sub TankStep()
    Dim dx, dy, dz, want As Double
    Dim can As Boolean
    can = plControl AndAlso plAlive
    If can Then Crosshair
    Damage
    If Not plAlive Then
        deadT += rdt : plSpeed = 0
    Else
        dx = aimX - plX : dz = aimZ - plZ : want = Wrap(YawTo(dx, dz) - plYaw) : turYaw = Wrap(turYaw + Wrap(want - turYaw) * Min(1.0, dt * 18))
        gunPit = Ease(gunPit, Clamp(AtnR(aimY - plY - 1.15, Sqr(dx * dx + dz * dz)) * R2D - hullP, -9, 32), 18) : Drive : TmPose plX, plY, plZ, hullP, plYaw, hullR
    End If
    TmWeapons amSpin, amKick, amRail, wpCannon : TmMuzzle 0 : dx = muX : dy = muY : dz = muZ : TmMuzzle 1 + amShots Mod 2
    ArmsStep can AndAlso (MouseDown(1) OrElse KeyDown(KEY_CTRL) OrElse Pad(7)), can AndAlso (MouseDown(2) OrElse KeyDown(KEY_E) OrElse Pad(6)), can AndAlso (MouseDown(3) OrElse KeyDown(KEY_Q) OrElse Pad(5)), can AndAlso (KeyDown(KEY_F) OrElse Pad(3)), dx, dy, dz, muX, muY, muZ
End Sub

' The world point under the crosshair: enemy spheres, drones, then the ground.
Sub Aim(k As Double)
    Dim dx, dy, dz, l, best, t, m, ox, oy, oz As Double
    Dim i As Integer
    dx = fX + rX * (curX - SW / 2) / k + uX * (SH / 2 - curY) / k : dy = fY + uY * (SH / 2 - curY) / k : dz = fZ + rZ * (curX - SW / 2) / k + uZ * (SH / 2 - curY) / k : l = 1 / Sqr(dx * dx + dy * dy + dz * dz)
    dx *= l : dy *= l : dz *= l
    ' The ray starts beside the tank, so nothing between camera and tank counts.
    ox = camX + dx * 12 : oy = camY + dy * 12 : oz = camZ + dz * 12 : best = RayGround(ox, oy, oz, dx, dy, dz, 600)
    If best < 0 Then best = 500
    aimHot = False
    For i = 0 To TGMAX
        If tgKind(i) <> 0 Then
            t = (tgX(i) - ox) * dx + (tgY(i) - oy) * dy + (tgZ(i) - oz) * dz
            If t > 0 AndAlso t < best + tgR(i) Then
                m = Dist3(ox + dx * t - tgX(i), oy + dy * t - tgY(i), oz + dz * t - tgZ(i))
                If m < tgR(i) Then best = Max(1.0, t - Sqr(tgR(i) * tgR(i) - m * m) * 0.6) : aimHot = True
            End If
        End If
    Next
    l = Min(best, 320.0)
    If SwarmHit(ox, oy, oz, ox + dx * l, oy + dy * l, oz + dz * l, 1.2) >= 0 Then best = Dist3(swHX - ox, swHY - oy, swHZ - oz) : aimHot = True
    aimX = ox + dx * best : aimY = oy + dy * best : aimZ = oz + dz * best
End Sub

' CameraStep moves the camera for camMode and writes camX to uZ (state). Call it after everything has moved.
' The lowest free height for the camera: clear of the ground around it and of ridges between it and the tank.
Function CamFloor(x As Double, z As Double) As Double
    Dim i As Integer
    Dim k, h, best As Double
    best = HeightAt(x, z) + 1.8
    For i = 0 To 5 : best = Max(best, HeightAt(x + CosR(i * PI / 3) * 3.4, z + SinR(i * PI / 3) * 3.4) + 1.2) : Next
    For i = 1 To 4
        k = i * 0.22 : h = HeightAt(plX + (x - plX) * k, plZ + (z - plZ) * k) - plY + 0.6
        If h > 0 Then best = Max(best, plY + 1 + h / k)
    Next
    Return Min(best, Max(plY + 14, HeightAt(x, z) + 1.8))
End Function

Public Sub CameraStep()
    Dim yaw, pit, a, p, d, sy, cy, k, jx, jy As Double
    If cam = 0 Then cam = CreateCamera(camFov)
    If camMode = 2 Then Exit Sub
    If camMode = 1 Then
        cmYaw += cmSpin * rdt : a = cmYaw * D2R : p = cmPitch * D2R : camX = cmX + SinR(a) * CosR(p) * cmDist : camZ = cmZ + CosR(a) * CosR(p) * cmDist : camY = Max(cmY + SinR(p) * cmDist, HeightAt(camX, camZ) + 2)
        d = Sqr((cmX - camX) * (cmX - camX) + (cmZ - camZ) * (cmZ - camZ)) : yaw = YawTo(cmX - camX, cmZ - camZ) : pit = AtnR(cmY - camY, d) * R2D : camFov = 62
    Else
        yaw = plYaw : sy = SinR(yaw * D2R) : cy = CosR(yaw * D2R) : d = 11.8 + boostK * 1.2 + deadT * 7
        ' Height follows on a spring so that bumps do not shake the horizon.
        camH += (plY - camH) * Min(1.0, rdt * 7) : camX = plX + sy * d : camZ = plZ + cy * d
        k = Max(0.0, CamFloor(camX, camZ) - camH - 4.4) : camLift += (k - camLift) * Min(1.0, rdt * If(k > camLift, 9.0, 2.2)) : camY = Max(camH + 4.4 + deadT * 3 + camLift, HeightAt(camX, camZ) + 1.6)
        ' Look along the slope ahead, and up or down with the crosshair.
        k = Clamp(AtnR(HeightAt(plX - sy * 30, plZ - cy * 30) - HeightAt(plX, plZ), 30) * R2D, -10, 12) : camPitch += (k * 0.45 - camPitch) * Min(1.0, rdt * 3)
        pit = -7 + camPitch + (SH * 0.46 - curY) / SH * 17 - deadT * 4
        ' Never let the tank leave the lower third.
        k = AtnR(plY - camY, d) * R2D : pit = Clamp(pit, k + 7, k + 25) : camFov = 62 + boostK * 10 + Min(plSpeed, 30.0) * 0.12
    End If
    jx = RnR(-1, 1) * shake * shake : jy = RnR(-1, 1) * shake * shake : yaw += jx * 1.3 : pit += jy * 1.6 : camY += jy * 0.25 : PositionEntity cam, camX, camY, camZ : RotateEntity cam, pit, yaw, 0
    CameraFOV cam, camFov : CameraRange cam, 0.5, 2400 : sy = SinR(yaw * D2R) : cy = CosR(yaw * D2R) : a = SinR(pit * D2R) : p = CosR(pit * D2R) : fX = -sy * p : fY = a : fZ = -cy * p : rX = cy : rY = 0 : rZ = -sy
    uX = sy * a : uY = p : uZ = cy * a
    If camMode = 0 Then Aim SH * 0.5 * CosR(camFov * D2R * 0.5) / SinR(camFov * D2R * 0.5)
    ' Under a menu or title camera the guns rest, pointing ahead.
    If camMode = 1 Then aimX = plX - SinR(plYaw * D2R) * 60 : aimY = plY + 2 : aimZ = plZ - CosR(plYaw * D2R) * 60
End Sub
