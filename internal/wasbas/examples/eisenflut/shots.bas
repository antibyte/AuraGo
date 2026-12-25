' EISENFLUT - shots.bas (owner: combat): the enemies' projectiles with glow, trails, warnings and hits.
Import state
Import maths
Import terrain
Import fx
Import sfx

' One projectile; slot is the target slot of a seeker, near marks that it has whizzed past.
Type Shot
    x As Double
    y As Double
    z As Double
    vx As Double
    vy As Double
    vz As Double
    tx As Double
    ty As Double
    tz As Double
    a As Double
    dmg As Double
    speed As Double
    kind As Integer
    slot As Integer
    near As Boolean
End Type
Const NS = 199
Dim s(NS) As Shot
Dim n, frame As Integer

' Clears the sky; seeker target slots are given back.
Public Sub ShotsReset()
    Dim i As Integer
    For i = 0 To n - 1 : TargetFree s(i).slot : Next
    n = 0
End Sub

' ShotAt fires at a world point. kind 0 bolt (fast, straight), 1 plasma ball, 2 mortar (arc, crater), 3 seeker (turns).
Public Sub ShotAt(kind As Integer, x As Double, y As Double, z As Double, tx As Double, ty As Double, tz As Double, speed As Double, damage As Double)
    Dim l, t As Double
    If n > NS Then Exit Sub
    l = Max(0.1, Dist3(tx - x, ty - y, tz - z)) : s(n).x = x : s(n).y = y : s(n).z = z : s(n).tx = tx : s(n).ty = ty : s(n).tz = tz
    s(n).kind = kind : s(n).speed = speed : s(n).dmg = damage : s(n).a = 0 : s(n).near = False : s(n).slot = -1
    If kind = 2 Then
        ' The arc that lands on the point after its flight time.
        t = Max(0.8, l / Max(1.0, speed)) : ty = HeightAt(tx, tz) : s(n).ty = ty : s(n).vx = (tx - x) / t : s(n).vy = (ty - y) / t + 9 * t : s(n).vz = (tz - z) / t
    Else
        s(n).vx = (tx - x) / l * speed : s(n).vy = (ty - y) / l * speed : s(n).vz = (tz - z) / l * speed
    End If
    If kind = 3 Then s(n).slot = TargetNew(T_WALKER) : s(n).vy += speed * 0.6
    FxOrb x, y, z, 0.7, G_RED : Sfx If(kind = 1, X_PLASMA, If(kind = 0, X_BEAM, X_MISSILE)), x, y, z, 0.6 : n += 1
End Sub

' The pulsing ring on the ground where a mortar shell will land.
Sub Warning(x As Double, z As Double, a As Double)
    FxCircle x, z, 5, 0.07, G_RED : FxCircle x, z, 5 * (1 - (a * 1.4 - Int(a * 1.4))), 0.05, G_ORANGE : FxCircle x, z, 0.5, 0.1 + 0.05 * SinR(a * 14), G_RED
End Sub

' The end of a shot: blast, crater or sparks.
Sub Burst(i As Integer)
    If s(i).kind = 2 Then
        Boom s(i).x, s(i).y + 0.5, s(i).z, 5 : Crater s(i).x, s(i).z, 3.6, 1.1
        If Dist3(plX - s(i).x, plY - s(i).y, plZ - s(i).z) < 6.5 Then HurtPlayer s(i).dmg, s(i).x, s(i).z
    ElseIf s(i).kind = 3 Then
        Boom s(i).x, s(i).y, s(i).z, 2.5
    Else
        FxOrb s(i).x, s(i).y, s(i).z, 1.4, G_RED : Spark s(i).x, s(i).y + 0.2, s(i).z, 9, G_RED : Flash s(i).x, s(i).y + 0.5, s(i).z, G_RED, 120
        FxSmoke s(i).x, s(i).y + 0.3, s(i).z, 0, 2.5, 0, 0.3, 1.6, 0.8, FxDust()
    End If
    TargetFree s(i).slot : n -= 1 : s(i) = s(n)
End Sub

' ShotsStep moves the shots, hits the tank and the ground and draws them as beams.
Public Sub ShotsStep()
    Dim i, k As Integer
    Dim x, y, z, dx, dy, dz, l, t, d, turn, l2 As Double
    frame += 1
    For i = n - 1 To 0 Step -1
        k = s(i).kind : s(i).a += dt
        If k = 2 Then
            s(i).vy -= 18 * dt
        ElseIf k = 3 Then
            ' A seeker bends towards the tank at a limited rate, so it can be dodged.
            dx = plX - s(i).x : dy = plY + 0.5 - s(i).y : dz = plZ - s(i).z : l = s(i).speed / Max(0.1, Dist3(dx, dy, dz)) : turn = Min(1.0, dt * If(s(i).a < 0.5, 0.6, 2.2))
            s(i).vx += (dx * l - s(i).vx) * turn : s(i).vy += (dy * l - s(i).vy) * turn : s(i).vz += (dz * l - s(i).vz) * turn
        End If
        x = s(i).x : y = s(i).y : z = s(i).z : s(i).x += s(i).vx * dt : s(i).y += s(i).vy * dt : s(i).z += s(i).vz * dt : dx = s(i).x - x : dy = s(i).y - y : dz = s(i).z - z
        l2 = dx * dx + dy * dy + dz * dz + 0.000001 : t = Clamp(((plX - x) * dx + (plY + 0.3 - y) * dy + (plZ - z) * dz) / l2, 0, 1) : d = Dist3(x + dx * t - plX, y + dy * t - plY - 0.3, z + dz * t - plZ)
        l = 1 / Sqr(l2) : dx *= l : dy *= l : dz *= l : x = s(i).x : y = s(i).y : z = s(i).z
        If plAlive AndAlso d < 2.6 AndAlso k <> 2 Then
            HurtPlayer s(i).dmg, x - dx * 8, z - dz * 8 : Burst i
        ElseIf y < HeightAt(x, z) + 0.2 OrElse s(i).a > 9 OrElse (s(i).slot >= 0 AndAlso TargetHurt(s(i).slot) > 0) Then
            If s(i).slot >= 0 AndAlso y > HeightAt(x, z) + 0.2 Then Reward 25, 0
            Burst i
        Else
            If Not s(i).near AndAlso d < 7 AndAlso k <> 2 Then s(i).near = True : Sfx X_PLASMA, x, y, z, 0.45
            If k = 0 Then
                Beam x - dx * 3.2, y - dy * 3.2, z - dz * 3.2, x, y, z, 0.3, G_RED : FxOrb x, y, z, 0.28, G_RED
            ElseIf k = 1 Then
                FxOrb x, y, z, 0.65 + 0.12 * SinR(s(i).a * 30), G_RED : Beam x - dx * 4, y - dy * 4, z - dz * 4, x, y, z, 0.45, G_ORANGE
                Beam x, y, z, x + RnR(-1.4, 1.4), y + RnR(-1.4, 1.4), z + RnR(-1.4, 1.4), 0.08, G_ORANGE
            Else
                TargetAt s(i).slot, x, y, z, 1.3 : FxOrb x, y, z, If(k = 2, 0.6, 0.45), G_ORANGE : Beam x - dx * 2.2, y - dy * 2.2, z - dz * 2.2, x + dx * 0.4, y + dy * 0.4, z + dz * 0.4, 0.35, G_RED
                If (i + frame) Mod 3 = 0 Then FxSmoke x - dx, y - dy, z - dz, RnR(-0.4, 0.4), 0.6, RnR(-0.4, 0.4), 0.25, 1.3, 0.9, RGB(78, 62, 58)
                If k = 2 Then Warning s(i).tx, s(i).tz, s(i).a
            End If
        End If
    Next
End Sub
