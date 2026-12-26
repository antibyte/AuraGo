' EISENFLUT - fx.bas (owner: combat): explosions, smoke, sparks, debris, beams, orbs, flashes and rings.
' Batch meshes rebuilt every frame and six moved emitters.
Import state
Import maths
Import kit
Import terrain
Import sfx
Import fxmesh

' One moving thing: puffs (s0 to s1 metres), sparks, debris (s0 size, s1 turn), shock rings and delayed blasts.
Type Bit
    x As Double
    y As Double
    z As Double
    vx As Double
    vy As Double
    vz As Double
    a As Double
    l As Double
    s0 As Double
    s1 As Double
    c As Integer
End Type
Const PM = 519
Const SM = 699
Const DM = 299
Dim pf(PM), sp(SM), db(DM), rg(15), ev(31) As Bit
Dim pn, sn, dn, rgN, evN, popN, li, frame As Integer
Dim pNext(PM), head(63), lampC(4), lamp(4), fire(2), core(2), mSmoke(5), mDebris, mGlow, mHalo, nGlow, nHalo, texFire As Integer
Dim lampP(4) As Double

' Builds the fire texture, the emitters in three size classes, the lamp pool and the soft textures.
Public Sub FxInit()
    Dim im, x, y, i, c, n As Integer
    Dim d, u, w As Double
    n = If(tiny, 16, 128) : im = CreateImage(n, n)
    For y = 0 To n - 1
        For x = 0 To n - 1
            u = x * 2.0 / n - 1 : w = y * 2.0 / n - 1 : d = Max(0.0, 1 - Sqr(u * u + w * w))
            d = d * Sqr(d) * Clamp(Noise2(x * 7.0 / n, y * 7.0 / n, 11) * 1.7 + Noise2(x * 19.0 / n, y * 19.0 / n, 3) * 0.6 - 0.35, 0.08, 1.6) : c = CInt(Clamp(d * 330, 0, 255)) : SetPixel im, x, y, RGB(c, c, c)
        Next
    Next
    texFire = CreateTexture(im) : FreeImage im
    For i = 0 To 2 : fire(i) = CreateEmitter(If(tiny, 40, 900), texFire) : core(i) = CreateEmitter(If(tiny, 20, 300)) : Next
    EmitterLook fire(0), RGB(255, 180, 80), RGB(120, 22, 0), 1.6, 3.6 : EmitterLook fire(1), RGB(255, 165, 70), RGB(100, 16, 0), 4.5, 10 : EmitterLook fire(2), RGB(255, 150, 60), RGB(90, 12, 0), 11, 24
    EmitterLook core(0), RGB(255, 250, 225), RGB(255, 130, 30), 4.5, 1.5 : EmitterLook core(1), RGB(255, 250, 230), RGB(255, 120, 25), 16, 6 : EmitterLook core(2), RGB(255, 248, 230), RGB(255, 100, 20), 52, 20
    For i = 0 To 4 : lamp(i) = CreateLight("point", RGB(255, 150, 70), 0) : Next
    FmInit
End Sub

' Forgets everything that is still flying or burning.
Public Sub FxReset()
    Dim i As Integer
    pn = 0 : sn = 0 : dn = 0 : rgN = 0 : evN = 0
    For i = 0 To 4 : lampP(i) = 0 : Next
    For i = 0 To 2 : EmitterRate fire(i), 0, 1 : EmitterRate core(i), 0, 1 : Next
End Sub

' One burst of an emitter moved to a point; grav lifts (positive) or drops the particles.
Sub Emit(e As Integer, x As Double, y As Double, z As Double, n As Integer, speed As Double, life As Double, grav As Double)
    PositionEntity e, x, y, z : EmitterMotion e, speed, 180, 0, grav, 0 : EmitterRate e, 0, life : EmitBurst e, n
End Sub
' A record with place, velocity, life, sizes and colour.
Function NewBit(x As Double, y As Double, z As Double, vx As Double, vy As Double, vz As Double, l As Double, s0 As Double, s1 As Double, c As Integer) As Bit
    Dim b As Bit
    b.x = x : b.y = y : b.z = z : b.vx = vx : b.vy = vy : b.vz = vz : b.l = l : b.s0 = s0 : b.s1 = s1 : b.c = c
    Return b
End Function

' Throws n glowing streaks of palette colour c.
Public Sub Spark(x As Double, y As Double, z As Double, n As Integer, c As Integer, Optional v As Double = 11)
    Dim i As Integer
    For i = 1 To n
        If sn <= SM Then sp(sn) = NewBit(x, y, z, RnR(-v, v), RnR(-v * 0.3, v * 1.3), RnR(-v, v), RnR(0.2, 0.8), 1, 0, c) : sn += 1
    Next
End Sub

' One smoke cloud with a velocity, s0 to s1 metres radius. A full buffer overwrites some old cloud.
Public Sub FxSmoke(x As Double, y As Double, z As Double, vx As Double, vy As Double, vz As Double, s0 As Double, s1 As Double, life As Double, col As Integer)
    Dim i As Integer = pn
    If pn > PM Then i = CInt(Int(Rn() * PM)) Else pn += 1
    pf(i) = NewBit(x, y, z, vx, vy, vz, life, s0, s1, col)
End Sub

' Leaves one cloud of smoke (shade 0 black to 1 white) or, with a tint, of dust in that colour.
Public Sub Puff(x As Double, y As Double, z As Double, size As Double, life As Double, shade As Double, Optional tint As Integer = -1)
    Dim c As Integer = CInt(Clamp(shade, 0, 1) * 255)
    If tint < 0 Then tint = RGB(c, c, c)
    FxSmoke x, y, z, RnR(-0.6, 0.6), RnR(0.5, 1.8), RnR(-0.6, 0.6), size * 0.5, size * 1.3, life, tint
End Sub

' What the ground of this biome throws up.
Public Function FxDust() As Integer
    Return If(biome = B_ICE, RGB(225, 236, 250), If(biome = B_LAVA, RGB(95, 80, 75), RGB(208, 165, 118)))
End Function

' Short coloured light from the pool; the weakest lamp is taken.
Public Sub Flash(x As Double, y As Double, z As Double, c As Integer, power As Double)
    Dim i As Integer
    For i = 0 To 4
        If lampP(i) < lampP(li) Then li = i
    Next
    If lampP(li) > power * 1.5 Then Exit Sub
    lampP(li) = power : lampC(li) = GlowRGB(c) : PositionEntity lamp(li), x, y, z : LightColor lamp(li), lampC(li), power : LightRange lamp(li), Min(400.0, Sqr(power) * 1.2)
End Sub
' A shock wave along the ground that grows to radius r.
Public Sub Ring(x As Double, y As Double, z As Double, r As Double, life As Double, c As Integer)
    If rgN > 15 Then Exit Sub
    rg(rgN) = NewBit(x, y, z, 0, 0, 0, life, 0, r, c) : rgN += 1
End Sub

' A blast that happens later; a negative size is the last, double one of the colossus.
Sub Later(t As Double, x As Double, y As Double, z As Double, size As Double)
    If evN > 31 Then Exit Sub
    ev(evN) = NewBit(x, y, z, 0, 0, 0, t, size, 0, 0) : evN += 1
End Sub

' One stage of an explosion without sound and shake: flash, fire, sparks, dark smoke, dust ring, debris, ring.
Sub Blast(x As Double, y As Double, z As Double, size As Double)
    Dim i, k, n, c As Integer
    Dim a, v, r, gy As Double
    k = If(size <= 3, 0, If(size <= 11, 1, 2)) : gy = HeightAt(x, z) : Flash x, y + size * 0.5, z, G_ORANGE, 90 * size + 55 * size * size : y += size * 0.2
    Emit core(k), x, y, z, 7, size * 0.3, If(k = 0, 0.11, If(k = 1, 0.18, 0.32)), 0
    Emit fire(k), x, y, z, CInt(Min(46.0, 9 + size * 1.6)), size * If(k = 2, 0.5, 0.85), If(k = 0, 0.4, If(k = 1, 0.85, 1.25)), size * 0.35
    If k > 0 Then Emit fire(k - 1), x, y + size * 0.2, z, CInt(Min(34.0, size * 2)), size * 0.95, If(k = 1, 0.4, 0.6), -size * 0.3
    v = 8 + Sqr(size) * 7 : Spark x, y, z, CInt(Min(50.0, 5 + size * 3)), G_ORANGE, v : Spark x, y, z, CInt(Min(30.0, 3 + size * 2)), G_AMBER, v * 0.7
    For i = 1 To CInt(Min(34.0, 4 + size * 1.3))
        c = CInt(RnR(26, 60)) : r = size * RnR(0.05, 0.55) : a = Rn() * 6.3
        FxSmoke x + CosR(a) * r, y + size * RnR(-0.1, 0.45), z + SinR(a) * r, CosR(a) * size * 0.2, RnR(0.8, 2.2) + size * 0.22, SinR(a) * size * 0.2, size * 0.2, size * RnR(0.45, 0.75), RnR(1.4, 2.4) + size * 0.09, RGB(c + 5, c, c)
    Next
    If y - gy < size + 1 Then
        n = CInt(Min(40.0, 10 + size))
        For i = 0 To n - 1
            a = (i + Rn() * 0.6) * 6.283 / n : v = size * RnR(1.3, 2.0) + 3
            FxSmoke x + CosR(a) * size * 0.4, gy + size * 0.08 + 0.2, z + SinR(a) * size * 0.4, CosR(a) * v, RnR(0.2, 1.2), SinR(a) * v, size * 0.1 + 0.3, size * 0.36 + 0.7, RnR(0.8, 1.5) + size * 0.04, FxDust()
        Next
    End If
    For i = 1 To CInt(Min(36.0, size * 1.6))
        v = 6 + Sqr(size) * 5 : Shard x, y + 0.3, z, RnR(-v, v), RnR(v * 0.3, v * 1.6), RnR(-v, v), RnR(0.12, 0.26) + size * RnR(0.006, 0.024), RnR(1.5, 3.5), Rn() < 0.45
    Next
    If size >= 4 Then Ring x, Max(gy + 0.5, y - size * 0.4), z, size * 2.6, 0.35 + size * 0.01, G_ORANGE
End Sub
' One tumbling piece of metal; hot ones glow and trail smoke.
Sub Shard(x As Double, y As Double, z As Double, vx As Double, vy As Double, vz As Double, size As Double, life As Double, hot As Boolean)
    If dn > DM Then Exit Sub
    db(dn) = NewBit(x, y, z, vx, vy, vz, life, size, Rn() * 6, If(hot, 1, 0)) : dn += 1
End Sub

' An explosion with sound and camera shake by distance; big ones chain into a long event.
Public Sub Boom(x As Double, y As Double, z As Double, size As Double)
    Dim i As Integer
    shake = Max(shake, Min(1.3, size * 0.11 / (1 + Dist3(x - plX, y - plY, z - plZ) / (8 + size * 3)))) : Sfx If(size >= 12, X_BIGBOOM, X_BOOM), x, y, z, Clamp(size / 8, 0.4, 2) : Blast x, y, z, size
    If size < 15 Then Exit Sub
    For i = 1 To If(size >= 35, 14, 5) : Later If(size >= 35, i * 0.11 + Rn() * 0.1, i * 0.12), x + RnR(-size, size) * 0.55, y + RnR(-0.2, 0.7) * size, z + RnR(-size, size) * 0.55, size * RnR(0.2, 0.38) : Next
    If size >= 35 Then Later 1.85, x, y + size * 0.3, z, -size * 0.8
End Sub

' The burst of one drone; only the first of a frame get sparks and a falling splinter.
Public Sub Pop(x As Double, y As Double, z As Double, dirX As Double, dirY As Double, dirZ As Double)
    popN += 1
    If popN > 140 Then Exit Sub
    Emit core(0), x, y, z, 1, 0, 0.1, 0 : Sfx X_POP, x, y, z, 0.7
    If popN > 40 Then Exit Sub
    Emit fire(0), x, y, z, 3, 2.5, 0.28, 1 : Spark x, y, z, 4, G_ORANGE, 9 : Shard x, y, z, dirX * 0.6 + RnR(-3, 3), dirY * 0.4 + RnR(0, 5), dirZ * 0.6 + RnR(-3, 3), RnR(0.22, 0.4), 2.2, popN < 16
End Sub

' One glowing line for this frame, with a soft halo.
Public Sub Beam(x1 As Double, y1 As Double, z1 As Double, x2 As Double, y2 As Double, z2 As Double, w As Double, c As Integer)
    If nGlow = 0 Then nGlow = CreateMesh() : nHalo = CreateMesh()
    FmStrip nGlow, x1, y1, z1, x2, y2, z2, w, c : FmHalo nHalo, x1, y1, z1, x2, y2, z2, w * 3 + Min(w * 4, 0.7), c
End Sub

' FxOrb is a glowing ball for this frame: white heart, coloured shell, soft halo.
Public Sub FxOrb(x As Double, y As Double, z As Double, r As Double, c As Integer)
    If nGlow = 0 Then nGlow = CreateMesh() : nHalo = CreateMesh()
    FmDisc nGlow, x - fX * r * 0.2, y - fY * r * 0.2, z - fZ * r * 0.2, r * 0.4, G_WHITE : FmHalo nHalo, x, y, z, x, y, z, r * 2.2, c : FmHalo nHalo, x, y, z, x, y, z, r * 5, c
End Sub

' A thin glowing circle on the ground, for one frame.
Public Sub FxCircle(x As Double, z As Double, r As Double, w As Double, c As Integer)
    If nGlow = 0 Then nGlow = CreateMesh() : nHalo = CreateMesh()
    FmBand nGlow, x, -99, z, c, 40, r, w : FmBand nHalo, x, -99, z, c, 40, r - w * 4, w * 7
End Sub

' Moves a record under gravity g.
Sub Fly(ByRef b As Bit, g As Double)
    b.a += dt : b.vy += g * dt : b.x += b.vx * dt : b.y += b.vy * dt : b.z += b.vz * dt
End Sub

' Delayed blasts, lamps, smoke, sparks and debris; the shake dies down.
Public Sub FxStep()
    Dim i As Integer, k As Double, gy As Double
    Dim e As Bit
    shake = Max(0.0, shake - rdt * (0.5 + shake * 1.8)) : popN = 0 : frame += 1 : i = 0
    Do While i < evN
        ev(i).l -= dt
        If ev(i).l > 0 Then
            i += 1
        Else
            e = ev(i) : evN -= 1 : ev(i) = ev(evN)
            If e.s0 < 0 Then
                Boom e.x, e.y, e.z, -e.s0 * 0.7 : Blast e.x, e.y, e.z, -e.s0
            Else
                Blast e.x, e.y, e.z, e.s0 : Sfx X_BOOM, e.x, e.y, e.z, 1 : shake = Max(shake, 0.35)
            End If
        End If
    Loop
    For i = 0 To 4 : lampP(i) = If(lampP(i) < 5, 0, lampP(i) / (1 + 11 * dt)) : LightColor lamp(i), lampC(i), lampP(i) : Next
    k = 1 / (1 + 1.6 * dt)
    For i = pn - 1 To 0 Step -1
        pf(i).vx *= k : pf(i).vy *= k : pf(i).vz *= k : Fly pf(i), 0.7
        If pf(i).a >= pf(i).l Then pn -= 1 : pf(i) = pf(pn)
    Next
    For i = sn - 1 To 0 Step -1
        Fly sp(i), -22
        If sp(i).a >= sp(i).l Then sn -= 1 : sp(i) = sp(sn)
    Next
    For i = dn - 1 To 0 Step -1
        Fly db(i), -22 : db(i).s1 += dt * ((i Mod 7) - 3) * 3.5 : gy = HeightAt(db(i).x, db(i).z) + db(i).s0 * 0.3
        If db(i).y < gy Then db(i).y = gy : db(i).vy *= -0.3 : db(i).vx *= 0.55 : db(i).vz *= 0.55
        If db(i).c = 1 AndAlso (i + frame) Mod 4 = 0 AndAlso db(i).a < 1.1 AndAlso Abs(db(i).vy) > 2 Then FxSmoke db(i).x, db(i).y, db(i).z, 0, 0.4, 0, db(i).s0 * 0.8, db(i).s0 * 3.2, 0.8, RGB(70, 62, 60)
        If db(i).a >= db(i).l Then dn -= 1 : db(i) = db(dn)
    Next
End Sub

' Sorts the puffs into depth buckets and builds five layers from dense young to thin old smoke, and one of dust.
Sub DrawSmoke()
    Dim m(5) As Integer
    Dim i, b, k As Integer
    Dim r, f, d As Double
    For b = 0 To 63 : head(b) = -1 : Next
    For i = 0 To pn - 1
        d = (pf(i).x - camX) * fX + (pf(i).y - camY) * fY + (pf(i).z - camZ) * fZ
        If d > 0.5 Then b = CInt(Clamp(Sqr(d) * 3, 0, 63)) : pNext(i) = head(b) : head(b) = i
    Next
    For k = 5 To 0 Step -1 : m(k) = CreateMesh() : Next
    For b = 63 To 0 Step -1
        i = head(b)
        Do While i >= 0
            f = pf(i).a / pf(i).l : r = pf(i).s0 + (pf(i).s1 - pf(i).s0) * (1 - (1 - f) * (1 - f) * (1 - f))
            ' A cloud close to the lens would be a flat wall: shrink it away.
            r = Min(r * 1.45, ((pf(i).x - camX) * fX + (pf(i).y - camY) * fY + (pf(i).z - camZ) * fZ) * 0.5)
            If r > 0.05 Then
                k = If(pf(i).c = FxDust(), 5, CInt(Int(f * 4.99))) : If k = 5 Then r *= Min(1.0, (1 - f) * 2.5)
                ' Two turned copies hide the grain of a cloud that fills much of the picture.
                If r > 0.13 * Dist3(pf(i).x - camX, pf(i).y - camY, pf(i).z - camZ) Then
                    If k < 5 Then k = Min(4, k + If(r > 0.3 * Dist3(pf(i).x - camX, pf(i).y - camY, pf(i).z - camZ), 2, 1))
                    FmPuff m(k), pf(i).x, pf(i).y, pf(i).z, pf(i).c, r * 0.96, (i + 1) And 3, i * 2.9 - f
                End If
                FmPuff m(k), pf(i).x, pf(i).y, pf(i).z, pf(i).c, r, i And 3, i * 1.7 + f * ((i Mod 3) - 1)
            End If
            i = pNext(i)
        Loop
    Next
    For k = 5 To 0 Step -1
        EntityTexture m(k), texSmoke, "color" : EntityPBR m(k), 0, 1 : EntityShadow m(k), False, False : EntityEmissive m(k), FxDust(), If(k = 5, 0.3, 0.02)
        EntityAlpha m(k), If(k = 5, 0.3, 0.85 - k * 0.19)
        If mSmoke(k) <> 0 Then FreeEntity mSmoke(k)
        mSmoke(k) = m(k)
    Next
End Sub

' Tumbling shards: dark metal tetrahedra; hot ones carry an ember in the glow mesh.
Sub DrawDebris()
    Dim m, i, k, o As Integer
    Dim c, s, c2, s2, q, x, y, z, t As Double
    m = CreateMesh()
    For i = 0 To dn - 1
        q = db(i).s0 * Min(1.0, (db(i).l - db(i).a) * 2.5) : c = CosR(db(i).s1) : s = SinR(db(i).s1) : c2 = CosR(db(i).s1 * 1.7 + i) : s2 = SinR(db(i).s1 * 1.7 + i)
        For k = 0 To 3
            x = If(k = 0, 1.3, If(k = 3, 0.0, -0.6)) * q : y = If(k = 3, 0.7, 0.0) * q : z = If(k = 1, 0.8, If(k = 2, -0.8, 0.0)) * q : t = y * c2 - z * s2 : z = y * s2 + z * c2
            o = AddVertex(m, db(i).x + x * c + z * s, db(i).y + t, db(i).z + z * c - x * s) : VertexColor m, o, If(k = 3, RGB(130, 122, 118), RGB(48, 46, 50))
        Next
        o -= 3 : AddTriangle m, o, o + 3, o + 1 : AddTriangle m, o + 1, o + 3, o + 2 : AddTriangle m, o + 2, o + 3, o : AddTriangle m, o, o + 1, o + 2 : nTri += 4
        If db(i).c = 1 AndAlso db(i).a < 1.3 Then FmDisc nGlow, db(i).x, db(i).y + q * 0.3, db(i).z, q * 0.55 * (1.3 - db(i).a), G_ORANGE
    Next
    EntityPBR m, 0.7, 0.45 : EntityFlat m, True : EntityShadow m, False, False
    If mDebris <> 0 Then FreeEntity mDebris
    mDebris = m
End Sub

' Builds this frame's meshes: spark streaks, shock rings, debris, smoke; frees those of the frame before.
Public Sub FxDraw()
    Dim i, n As Integer
    Dim f, r, w, l As Double
    If nGlow = 0 Then nGlow = CreateMesh() : nHalo = CreateMesh()
    For i = 0 To sn - 1
        l = 0.05 + 0.0011 * Dist3(sp(i).x - camX, sp(i).y - camY, sp(i).z - camZ)
        FmStrip nGlow, sp(i).x - sp(i).vx * 0.035, sp(i).y - sp(i).vy * 0.035, sp(i).z - sp(i).vz * 0.035, sp(i).x, sp(i).y, sp(i).z, l * Min(1.0, (sp(i).l - sp(i).a) * 4), sp(i).c
    Next
    For i = rgN - 1 To 0 Step -1
        rg(i).a += dt : f = Min(1.0, rg(i).a / rg(i).l) : r = rg(i).s1 * (1 - (1 - f) * (1 - f)) : w = (0.1 + rg(i).s1 * 0.02) * (1 - f) : n = If(rg(i).s1 > 40, 80, 40)
        FmBand nGlow, rg(i).x, rg(i).y, rg(i).z, rg(i).c, n, r, w * 0.5 : FmBand nHalo, rg(i).x, rg(i).y, rg(i).z, rg(i).c, n, r - w * 1.5, w * 3
        If f >= 1 Then rgN -= 1 : rg(i) = rg(rgN)
    Next
    DrawDebris : DrawSmoke : KitPalette nGlow, 4.5 : EntityTexture nHalo, texHalo, "color" : EntityTexture nHalo, texHalo, "emissive" : EntityColor nHalo, 0 : EntityEmissive nHalo, RGB(255, 255, 255), 2.2 : EntityShadow nHalo, False, False : EntityAlpha nHalo, 0.75
    If mGlow <> 0 Then FreeEntity mGlow : FreeEntity mHalo
    mGlow = nGlow : mHalo = nHalo : nGlow = 0 : nHalo = 0
End Sub
