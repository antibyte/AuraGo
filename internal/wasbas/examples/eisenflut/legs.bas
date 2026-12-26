' EISENFLUT - legs.bas: bodies and legs of the walking machines. A planted foot never moves over the ground;
' a step starts when it is too far from its rest place under the hip and swings on an arc. Hip, knee and foot are
' solved analytically and the body rides on its feet with springs. The walker slots are shared with boss/walkers.
Import state
Import maths
Import terrain
Import fx
Import sfx
Import shots
Public Const LGN = 15
Public Dim lgKind(LGN), lgLand(LGN), lgFire(LGN), lgOn(LGN), lgWay(LGN) As Integer ' lgOn: 0 free, 1 walks, 2 falls
Public Dim lgX(LGN), lgY(LGN), lgZ(LGN), lgYaw(LGN), lgPitch(LGN), lgRoll(LGN), lgVX(LGN), lgVZ(LGN) As Double
Public Dim lgHp(LGN), lgHpMax(LGN), lgShock(LGN), lgCrouch(LGN), lgLean(LGN), lgGX(LGN), lgGZ(LGN), lgHideT(LGN), lgLeanR(LGN) As Double
Dim hdX(LGN), hdZ(LGN) As Double
Public Dim lgLeg(LGN, 5), lgEnt(LGN, 5, 2), lgPart(LGN, 17) As Integer ' leg state 0 sound, 1 damaged, 2 gone; thigh, shin, foot
Public Dim lgFX(LGN, 5), lgFY(LGN, 5), lgFZ(LGN, 5), lgKX(LGN, 5), lgKY(LGN, 5), lgKZ(LGN, 5) As Double ' feet, knees
Public Dim lgSwing(LGN, 5) As Double ' progress of a step from 0 to 1, below 0 while planted
Public Dim lgTX(7), lgTY(7), lgTZ(7) As Double ' joints of the scorpion's tail
Public Dim lgPX, lgPY, lgPZ As Double ' result of LegsW
' The build of each kind: legs, body height over the feet, hips, rest places, bone lengths, ankle and gait.
Public Dim rgN(4) As Integer
Public Dim rgStand(4), rgHX(4), rgHY(4), rgHZ(4), rgRX(4), rgRZ(4), rgL1(4), rgL2(4), rgAnk(4), rgTrig(4), rgT(4), rgLift(4) As Double
Dim stX(LGN, 5), stY(LGN, 5), stZ(LGN, 5), tx(LGN, 5), tz(LGN, 5), dur(LGN, 5), lift(LGN, 5), fYaw(LGN, 5) As Double : Dim vy(LGN), vp(LGN), vr(LGN), swX(LGN), swZ(LGN) As Double : Dim side, row As Double

Sub Rig(k As Integer, n As Integer, stand As Double, hx As Double, hy As Double, hz As Double, rx As Double, rz As Double, l1 As Double, l2 As Double, ank As Double, trig As Double, t As Double, lf As Double)
    rgN(k) = n : rgStand(k) = stand : rgHX(k) = hx : rgHY(k) = hy : rgHZ(k) = hz : rgRX(k) = rx : rgRZ(k) = rz : rgL1(k) = l1 : rgL2(k) = l2 : rgAnk(k) = ank : rgTrig(k) = trig : rgT(k) = t : rgLift(k) = lf
End Sub

Public Sub LegsInit()
    Rig W_STRIDER, 4, 4.0, 1.15, -0.2, 1.25, 3.1, 2.5, 3.0, 4.2, 0.45, 1.3, 0.26, 1.1 : Rig W_MORTAR, 4, 3.5, 2.2, -0.3, 1.6, 4.7, 3.7, 3.2, 4.1, 0.55, 1.5, 0.5, 1.0
    Rig W_GUARD, 4, 8.0, 3.1, -0.9, 2.7, 6.4, 5.2, 5.8, 7.6, 1.1, 2.6, 0.7, 2.0 : Rig W_SCORPION, 6, 4.6, 2.4, -0.4, 4.0, 7.8, 6.8, 4.6, 6.4, 0.6, 1.8, 0.32, 1.6
    Rig W_COLOSSUS, 4, 32.0, 11.0, -4.0, 9.0, 19.0, 16.0, 20.0, 27.0, 3.0, 5.5, 1.15, 6.0
End Sub

' LegSide sets side (-1 left, 1 right) and row (-1 front to 1 back) of leg i.
Sub LegSide(k As Integer, i As Integer)
    side = (i Mod 2) * 2 - 1 : row = (i \ 2) * 2.0 / (rgN(k) \ 2 - 1) - 1
End Sub

' LegsW turns a point of the body's own space into the world (lgPX, lgPY, lgPZ).
Public Sub LegsW(w As Integer, x As Double, y As Double, z As Double)
    Dim r As Double = lgRoll(w) * D2R : Dim p As Double = lgPitch(w) * D2R : Dim a As Double = lgYaw(w) * D2R : Dim x1 As Double = x * CosR(r) - y * SinR(r) : Dim y1 As Double = x * SinR(r) + y * CosR(r)
    Dim y2 As Double = y1 * CosR(p) - z * SinR(p) : Dim z2 As Double = y1 * SinR(p) + z * CosR(p) : lgPX = lgX(w) + swX(w) + x1 * CosR(a) + z2 * SinR(a) : lgPY = lgY(w) + y2
    lgPZ = lgZ(w) + swZ(w) - x1 * SinR(a) + z2 * CosR(a)
End Sub

' Rest puts the rest place of leg i on the ground plane into lgPX, lgPZ.
Sub Rest(w As Integer, i As Integer)
    Dim k As Integer = lgKind(w) : LegSide k, i : Dim a As Double = lgYaw(w) * D2R : lgPX = lgX(w) + side * rgRX(k) * CosR(a) + row * rgRZ(k) * SinR(a)
    lgPZ = lgZ(w) - side * rgRX(k) * SinR(a) + row * rgRZ(k) * CosR(a)
End Sub

Public Sub LegsSpawn(w As Integer, kind As Integer, x As Double, z As Double, yaw As Double)
    lgKind(w) = kind : lgX(w) = x : lgZ(w) = z : lgYaw(w) = yaw : lgVX(w) = 0 : lgVZ(w) = 0 : lgPitch(w) = 0 : lgRoll(w) = 0 : lgLeanR(w) = 0 : lgCrouch(w) = 0 : lgLean(w) = 0 : lgShock(w) = 0 : lgLand(w) = 0
    vy(w) = 0 : vp(w) = 0 : vr(w) = 0 : swX(w) = 0 : swZ(w) = 0 : Dim i As Integer : Dim sum As Double
    For i = 0 To rgN(kind) - 1 : Rest w, i : lgFX(w, i) = lgPX : lgFZ(w, i) = lgPZ : lgFY(w, i) = HeightAt(lgPX, lgPZ) : lgSwing(w, i) = -1 : lgLeg(w, i) = 0 : fYaw(w, i) = yaw : sum += lgFY(w, i) : Next
    lgY(w) = sum / rgN(kind) + rgStand(kind)
End Sub

' LegsDrive eases towards a wanted velocity and turns at most rate degrees per second.
Public Sub LegsDrive(w As Integer, wx As Double, wz As Double, yaw As Double, rate As Double, accel As Double)
    lgVX(w) = Ease(lgVX(w), wx, accel) : lgVZ(w) = Ease(lgVZ(w), wz, accel) : lgYaw(w) = Wrap(lgYaw(w) + Clamp(Wrap(yaw - lgYaw(w)) * 3, -rate, rate) * dt)
    lgX(w) = Clamp(lgX(w) + lgVX(w) * dt, -WORLD + 12, WORLD - 12) : lgZ(w) = Clamp(lgZ(w) + lgVZ(w) * dt, -WORLD + 12, WORLD - 12)
End Sub

' LegsKick throws the body: up in metres per second, pitch in degrees per second (recoil, hits).
Public Sub LegsKick(w As Integer, up As Double, pit As Double)
    vy(w) += up : vp(w) += pit
End Sub

' Lift2 starts a swing of leg i to x, z.
Sub Lift2(w As Integer, i As Integer, x As Double, z As Double, t As Double, lf As Double)
    stX(w, i) = lgFX(w, i) : stY(w, i) = lgFY(w, i) : stZ(w, i) = lgFZ(w, i) : tx(w, i) = x : tz(w, i) = z : dur(w, i) = t : lift(w, i) = lf : lgSwing(w, i) = 0
End Sub

' LegsStomp raises one foot high and slams it down again.
Public Sub LegsStomp(w As Integer, i As Integer)
    Dim k As Integer = lgKind(w)
    If lgSwing(w, i) < 0 AndAlso lgLeg(w, i) < 2 Then Lift2 w, i, lgFX(w, i), lgFZ(w, i), rgT(k) * 1.8, rgLift(k) * 2.4
End Sub

' Group says which legs may swing together: diagonals and tripods; the giants lift one leg at a time.
Function Group(k As Integer, i As Integer) As Integer
    Return If(k = W_COLOSSUS, i, (i \ 2 + i) Mod 2)
End Function

' Land is the moment a foot arrives: dust, the weight in the body, sound, shake and for the colossus a crater.
Sub Land(w As Integer, i As Integer)
    Dim k As Integer = lgKind(w) : Dim x As Double = lgFX(w, i) : Dim y As Double = lgFY(w, i) : Dim z As Double = lgFZ(w, i) : Dim s As Double = rgStand(k) : lgLand(w) = lgLand(w) Or (1 << i) : LegSide k, i
    vy(w) -= 0.35 + s * 0.035 : vp(w) += row * 3 / (1 + s * 0.15) : vr(w) -= side * 3 / (1 + s * 0.15) : Dim n As Integer
    Dim dust As Integer = If(biome = B_ICE, RGB(225, 235, 245), If(biome = B_LAVA, RGB(90, 70, 60), RGB(196, 160, 118)))
    For n = 0 To If(k >= W_GUARD, 5, 1) : Puff x + RnR(-s, s) * 0.16, y + 0.3, z + RnR(-s, s) * 0.16, 0.35 + s * 0.09, 0.7 + s * 0.04, 0.7, dust : Next
    Sfx X_STEP, x, y, z, 0.35 + s * 0.06
    If k >= W_GUARD Then Dim near As Double = Max(0.0, 1 - Dist3(x - plX, 0, z - plZ) / (50 + s * 6)) : shake = Max(shake, near * If(k = W_COLOSSUS, 0.55, 0.14))
    If k = W_COLOSSUS Then Crater x, z, 6.5, 1.4
End Sub

' Steps moves the swinging feet and starts new steps, the worst placed foot first.
Sub Steps(w As Integer)
    Dim k As Integer = lgKind(w) : Dim i, best, busy As Integer : Dim s, e, ex, ez, bestE As Double : Dim speed As Double = Sqr(lgVX(w) * lgVX(w) + lgVZ(w) * lgVZ(w))
    Dim fast As Double = If(k = W_COLOSSUS AndAlso lgFire(w) > 2, 1.6, 1.0) : busy = -1
    For i = 0 To rgN(k) - 1
        If lgSwing(w, i) >= 0 Then
            lgSwing(w, i) += dt * fast / dur(w, i) : s = Min(1.0, lgSwing(w, i)) : Dim h As Double = SinR(PI * s) : Dim m As Double = s * s * (3 - 2 * s) : lgFX(w, i) = Mix(stX(w, i), tx(w, i), m)
            lgFZ(w, i) = Mix(stZ(w, i), tz(w, i), m) : lgFY(w, i) = Max(Mix(stY(w, i), HeightAt(tx(w, i), tz(w, i)), s) + h * lift(w, i), HeightAt(lgFX(w, i), lgFZ(w, i)) + h * lift(w, i) * 0.5)
            If s >= 1 Then
                lgSwing(w, i) = -1 : lgFY(w, i) = HeightAt(lgFX(w, i), lgFZ(w, i)) : fYaw(w, i) = lgYaw(w) : Land w, i
            Else
                busy = Group(k, i)
            End If
        Else
            ' a crater under a standing foot lets it drop straight down, never sideways
            lgFY(w, i) = Ease(lgFY(w, i), HeightAt(lgFX(w, i), lgFZ(w, i)), 5)
        End If
    Next
    If lgShock(w) > 0 Then Exit Sub
    best = -1 : bestE = rgTrig(k) * If(speed < 0.6 AndAlso busy < 0, 0.4, 1.0)
    For i = 0 To rgN(k) - 1
        If lgSwing(w, i) >= 0 OrElse lgLeg(w, i) > 1 Then Continue For
        Rest w, i : ex = lgPX - lgFX(w, i) : ez = lgPZ - lgFZ(w, i) : e = Sqr(ex * ex + ez * ez)
        If e > bestE AndAlso (busy < 0 OrElse busy = Group(k, i) OrElse e > rgTrig(k) * 3) Then best = i : bestE = e
    Next
    If best < 0 Then Exit Sub
    Dim ahead As Double = rgT(k) * If(speed < 0.6, 1.0, If(k = W_COLOSSUS, 2.2, 1.5))
    For i = 0 To rgN(k) - 1
        If lgSwing(w, i) >= 0 OrElse lgLeg(w, i) > 1 OrElse Group(k, i) <> Group(k, best) Then Continue For
        Rest w, i : ex = lgPX - lgFX(w, i) : ez = lgPZ - lgFZ(w, i)
        If i <> best AndAlso Sqr(ex * ex + ez * ez) < rgTrig(k) * 0.3 Then Continue For
        Lift2 w, i, lgPX + lgVX(w) * ahead, lgPZ + lgVZ(w) * ahead, rgT(k) * If(lgLeg(w, i) = 1, 1.5, 1.0), rgLift(k)
    Next
End Sub

' LegsStep walks: feet first, then the body settles on them.
Public Sub LegsStep(w As Integer)
    Dim k As Integer = lgKind(w) : lgLand(w) = 0 : Steps w : Dim i As Integer : Dim gy, sum, front, back, lft, rgt, sx, sz As Double
    For i = 0 To rgN(k) - 1
        LegSide k, i : gy = lgFY(w, i)
        If lgSwing(w, i) >= 0 Then gy = Mix(stY(w, i), HeightAt(tx(w, i), tz(w, i)), lgSwing(w, i)) : sx -= side : sz -= row
        gy -= rgStand(k) * 0.16 * lgLeg(w, i) : sum += gy
        If row < -0.5 Then front += gy
        If row > 0.5 Then back += gy
        If side < 0 Then lft += gy Else rgt += gy
    Next
    Dim h As Double = sum / rgN(k) + rgStand(k) * (1 - lgCrouch(w) * 0.42) : Dim pT As Double = AtnR((front - back) * 0.5, 2 * rgRZ(k)) * R2D * 0.8 + lgLean(w)
    Dim rT As Double = AtnR((rgt - lft) * 2 / rgN(k), 2 * rgRX(k)) * R2D * 0.7 + lgLeanR(w) : Dim st As Double = 55 / Sqr(rgStand(k)) : Dim dm As Double = Sqr(st) * 1.1
    vy(w) += ((h - lgY(w)) * st - vy(w) * dm) * dt : vp(w) += ((pT - lgPitch(w)) * st - vp(w) * dm) * dt : vr(w) += ((rT - lgRoll(w)) * st - vr(w) * dm) * dt : lgY(w) += vy(w) * dt : lgPitch(w) += vp(w) * dt
    lgRoll(w) += vr(w) * dt : swX(w) = Ease(swX(w), (sx * CosR(lgYaw(w) * D2R) + sz * SinR(lgYaw(w) * D2R)) * rgStand(k) * 0.025, 4)
    swZ(w) = Ease(swZ(w), (-sx * SinR(lgYaw(w) * D2R) + sz * CosR(lgYaw(w) * D2R)) * rgStand(k) * 0.025, 4)
End Sub

' LegsDraw solves every leg and places thigh, shin and foot. The knee bends up and away from the body.
Public Sub LegsDraw(w As Integer)
    Dim k As Integer = lgKind(w) : Dim i As Integer : Dim hx, hy, hz, ax, ay, az, ux, uz, r, ox, oz, l, d, c, a, kr, nf, nr, fa, pit As Double : Dim l1 As Double = rgL1(k) : Dim l2 As Double = rgL2(k)
    For i = 0 To rgN(k) - 1
        LegSide k, i : LegsW w, side * rgHX(k), rgHY(k), row * rgHZ(k) : hx = lgPX : hy = lgPY : hz = lgPZ : LegsW w, side * (rgHX(k) + 6), rgHY(k), row * (rgHZ(k) + 4) : ox = lgPX - hx : oz = lgPZ - hz
        NormalAt lgFX(w, i), lgFZ(w, i)
        If lgSwing(w, i) >= 0 Then nmX = 0 : nmY = 1 : nmZ = 0
        ax = lgFX(w, i) + nmX * rgAnk(k) : ay = lgFY(w, i) + nmY * rgAnk(k) : az = lgFZ(w, i) + nmZ * rgAnk(k) : ux = ax - hx : uz = az - hz : r = Sqr(ux * ux + uz * uz)
        If r < 0.2 Then ux = ox : uz = oz : r = 0.2
        l = 1 / Sqr(ux * ux + uz * uz) : ux *= l : uz *= l
        If ux * ox + uz * oz < 0 Then ux = -ux : uz = -uz : r = -r
        d = Clamp(Sqr(r * r + (ay - hy) * (ay - hy)), Abs(l2 - l1) + 0.05, l1 + l2 - 0.02) : c = Clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1) : a = AtnR(ay - hy, r) + AtnR(Sqr(1 - c * c), c)
        kr = l1 * CosR(a) : lgKX(w, i) = hx + ux * kr : lgKY(w, i) = hy + l1 * SinR(a) : lgKZ(w, i) = hz + uz * kr : fa = YawTo(ux, uz) : PositionEntity lgEnt(w, i, 0), hx, hy, hz
        RotateEntity lgEnt(w, i, 0), a * R2D, fa, 0 : PositionEntity lgEnt(w, i, 1), lgKX(w, i), lgKY(w, i), lgKZ(w, i) : pit = AtnR(ay - lgKY(w, i), r - kr) : RotateEntity lgEnt(w, i, 1), pit * R2D, fa, 0
        fa = fYaw(w, i) - side * (90 + row * 45) : nf = -nmX * SinR(fa * D2R) - nmZ * CosR(fa * D2R) : nr = nmX * CosR(fa * D2R) - nmZ * SinR(fa * D2R)
        PositionEntity lgEnt(w, i, 2), lgFX(w, i), lgFY(w, i), lgFZ(w, i)
        RotateEntity lgEnt(w, i, 2), AtnR(-nf, nmY) * R2D - If(lgSwing(w, i) >= 0, SinR(PI * lgSwing(w, i)) * 18, 0.0), fa, AtnR(-nr, nmY) * R2D
    Next
End Sub

' LegsPlace hangs an entity on the body at a local point, turned with it.
Public Sub LegsPlace(w As Integer, e As Integer, x As Double, y As Double, z As Double)
    If e = 0 Then Exit Sub
    LegsW w, x, y, z : PositionEntity e, lgPX, lgPY, lgPZ : RotateEntity e, lgPitch(w), lgYaw(w), lgRoll(w)
End Sub

' LegsFree frees every entity of a walker slot.
Public Sub LegsFree(w As Integer)
    Dim i, j As Integer
    For i = 0 To 17
        If lgPart(w, i) <> 0 Then FreeEntity lgPart(w, i)
        lgPart(w, i) = 0
    Next
    For i = 0 To 5
        For j = 0 To 2
            If lgEnt(w, i, j) <> 0 Then FreeEntity lgEnt(w, i, j)
            lgEnt(w, i, j) = 0
        Next
    Next
End Sub

' LegsSteer walks towards where the kind wants to be: clear of others, the border and steep ground.
Public Sub LegsSteer(w As Integer, dx As Double, dz As Double, d As Double, atGoal As Boolean)
    Dim k As Integer = lgKind(w) : Dim ux As Double = dx / d : Dim uz As Double = dz / d : Dim vx, vz, s, od, h0, t As Double : Dim j As Integer
    Dim speed As Double = If(k = W_STRIDER, 10.0, If(k = W_SCORPION, 7.0, 4.0))
    If lgGX(w) < 9000 AndAlso Dist3(plX - lgX(w), 0, plZ - lgZ(w)) > 90 Then
        If Not atGoal Then vx = ux : vz = uz
    ElseIf k = W_STRIDER Then
        s = Clamp((d - 55) / 15, -1, 1) : vx = ux * s - uz * lgWay(w) * (1 - Abs(s) * 0.6) : vz = uz * s + ux * lgWay(w) * (1 - Abs(s) * 0.6)
        If Rn() < dt * 0.12 Then lgWay(w) = -lgWay(w)
    ElseIf k = W_MORTAR Then
        s = If(d < 90, -1.0, If(d > 150, 1.0, 0.0)) : vx = ux * s : vz = uz * s
    Else
        s = If(d > If(k = W_GUARD, 24.0, 34.0), 1.0, 0.0) : vx = ux * s - (1 - s) * uz * lgWay(w) * 0.3 : vz = uz * s + (1 - s) * ux * lgWay(w) * 0.3
    End If
    If lgHideT(w) > 0 Then lgHideT(w) -= dt : od = Dist3(hdX(w) - lgX(w), 0, hdZ(w) - lgZ(w)) : s = If(od > 2, 1.0, 0.0) : vx = (hdX(w) - lgX(w)) / Max(1.0, od) * s : vz = (hdZ(w) - lgZ(w)) / Max(1.0, od) * s
    For j = 0 To LGN
        If j = w OrElse lgOn(j) = 0 Then Continue For
        od = Dist3(lgX(w) - lgX(j), 0, lgZ(w) - lgZ(j)) : s = rgRX(k) + rgRX(lgKind(j)) + 2
        If od < s AndAlso od > 0.1 Then vx += (lgX(w) - lgX(j)) / od * (1 - od / s) * 2 : vz += (lgZ(w) - lgZ(j)) / od * (1 - od / s) * 2
    Next
    If Abs(lgX(w)) > WORLD - 45 Then vx -= Sgn(lgX(w))
    If Abs(lgZ(w)) > WORLD - 45 Then vz -= Sgn(lgZ(w))
    h0 = HeightAt(lgX(w), lgZ(w))
    If HeightAt(lgX(w) + vx * 9, lgZ(w) + vz * 9) - h0 > 4.5 Then
        s = If(HeightAt(lgX(w) - vz * 9, lgZ(w) + vx * 9) < HeightAt(lgX(w) + vz * 9, lgZ(w) - vx * 9), 1.0, -1.0) : t = vx : vx = vx * 0.4 - vz * s * 0.9 : vz = vz * 0.4 + t * s * 0.9
    End If
    s = Sqr(vx * vx + vz * vz)
    If s > 1 Then vx /= s : vz /= s
    ' striders and fighters keep their front to the enemy and side-step
    LegsDrive w, vx * speed, vz * speed, YawTo(dx, dz), If(k = W_STRIDER, 130.0, 55.0), 2.2
End Sub

' LegsHide looks for a spot close by that the tank cannot see.
Public Sub LegsHide(w As Integer)
    Dim i As Integer : Dim x, z, dx, dy, dz, l As Double
    For i = 0 To 7
        x = lgX(w) + CosR(i * PI / 4) * 16 : z = lgZ(w) + SinR(i * PI / 4) * 16 : dx = x - plX : dy = HeightAt(x, z) + 3 - plY - 2 : dz = z - plZ : l = Dist3(dx, dy, dz)
        If RayGround(plX, plY + 2, plZ, dx / l, dy / l, dz / l, l) >= 0 Then hdX(w) = x : hdZ(w) = z : lgHideT(w) = RnR(2, 3.5) : Exit Sub
    Next
End Sub

' LegsTail eases every joint towards its curve and keeps the links their length.
Public Sub LegsTail(w As Integer, strike As Double, loose As Boolean)
    Dim i As Integer : Dim x, y, z, dx, dy, dz, l, f, side As Double
    For i = 0 To 7
        y = 0.7 + If(i < 1, 0.0, If(i = 1, 2.2, If(i = 2, 4.6, If(i = 3, 6.5, If(i = 4, 7.7, If(i = 5, 7.9, If(i = 6, 7.2, 5.8)))))))
        z = If(i = 0, 6.5, If(i = 1, 8.3, If(i = 2, 9.0, If(i = 3, 7.8, If(i = 4, 5.4, If(i = 5, 2.7, If(i = 6, 0.0, -2.5))))))) : x = SinR(gt * 1.4 + i * 0.55) * i * 0.17 * (1 - strike)
        If i > 4 Then y -= strike * (i - 4) * 0.9 : z -= strike * (i - 4) * 0.6
        LegsW w, x, y, z
        If loose Then
            lgTX(i) = lgPX : lgTZ(i) = lgPZ : lgTY(i) = Ease(lgTY(i), HeightAt(lgPX, lgPZ) + 0.8, 2)
        ElseIf i = 0 Then
            lgTX(i) = lgPX : lgTY(i) = lgPY : lgTZ(i) = lgPZ
        Else
            lgTX(i) = Ease(lgTX(i), lgPX, 11 - i) : lgTY(i) = Ease(lgTY(i), lgPY, 11 - i) : lgTZ(i) = Ease(lgTZ(i), lgPZ, 11 - i)
            dx = lgTX(i) - lgTX(i - 1) : dy = lgTY(i) - lgTY(i - 1) : dz = lgTZ(i) - lgTZ(i - 1) : l = 2.85 / Max(0.1, Dist3(dx, dy, dz))
            lgTX(i) = lgTX(i - 1) + dx * l : lgTY(i) = lgTY(i - 1) + dy * l : lgTZ(i) = lgTZ(i - 1) + dz * l
        End If
    Next
    Dim a As Double = lgYaw(w) * D2R
    For i = 0 To 6
        dx = lgTX(i + 1) - lgTX(i) : dy = lgTY(i + 1) - lgTY(i) : dz = lgTZ(i + 1) - lgTZ(i) : f = -dx * SinR(a) - dz * CosR(a) : side = dx * CosR(a) - dz * SinR(a)
        l = lgYaw(w) - AtnR(side, Abs(f) + 1) * R2D * Sgn(f) : x = AtnR(dy, f) * R2D : PositionEntity lgPart(w, 4 + i), lgTX(i), lgTY(i), lgTZ(i) : RotateEntity lgPart(w, 4 + i), x, l, 0
        If i = 6 Then PositionEntity lgPart(w, 11), lgTX(i), lgTY(i), lgTZ(i) : RotateEntity lgPart(w, 11), x, l, 0
    Next
End Sub

' LegsFire shoots from x, y, z at the tank and leads it by its velocity; hard decides how well.
Public Sub LegsFire(kind As Integer, x As Double, y As Double, z As Double, speed As Double, dmg As Double, scatter As Double)
    Dim t As Double = Dist3(plX - x, plY - y, plZ - z) / speed * If(hard = 0, 0.3, If(hard = 1, 0.75, 1.0)) : Dim s As Double = scatter * (1.6 - hard * 0.5)
    ShotAt kind, x, y, z, plX + plVX * t + RnR(-s, s), plY + 1 + RnR(-s, s) * 0.3, plZ + plVZ * t + RnR(-s, s), speed, dmg : Flash x, y, z, If(kind = 0, G_RED, G_ORANGE), 250
End Sub
