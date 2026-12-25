' EISENFLUT - flock.bas: the drones' data (structure of arrays) and their steering. Every frame the drones are
' counting-sorted by flock into one row per chunk; Parallel For steers each row with its own spatial hash grid, so
' only a chunk's own drones travel to its worker. The result depends on the drone count, never on the core count.
Import state
Import maths
Import terrain
Const FK_ROW = 8 ' x y z vx vy vz seed*32+flock ground (in) or bank (out)
Public Dim fkX(), fkY(), fkZ(), fkVX(), fkVY(), fkVZ(), fkBank() As Single
Public Dim fkSeed(), fkFl() As Integer
Public Dim fkDead() As Boolean
Public Dim fkN, fkCap, fkNF, fkMood As Integer
Public Dim fkT, fkPX, fkPY, fkPZ, fkR As Double ' own clock and the mood's point and radius
Public Dim fkDive(23) As Boolean ' the flock is in its attack run
Public Dim fkTX(511), fkTY(511) As Single ' lit pixels of the text, in the text plane
Public Dim fkNP As Integer
Public Dim fkRX As Double = 1 ' direction of the text's baseline
Public Dim fkRZ As Double
Public Dim fkHX, fkHY, fkHZ, fkHR, fkHT As Double ' the last blast: place, radius and seconds that drones still flee it
Public Dim fkSerial As Integer ' drones ever spawned; the newest still fountain
Dim born(15) As Integer
Dim bornT As Double
Dim par(23, 11) As Single ' per flock: centre 0-2, radii 3-5, omega 6, phase 7, shape 8, trail 9, width 10
Dim row(,) As Single
Dim gnd(64, 64) As Single
Dim gnAt, per, chunks As Integer
' Room for the drones; more drones mean more flocks (12 to 24).
Public Sub FlockRoom(room As Integer)
    fkCap = room : ReDim fkX(room - 1), fkY(room - 1), fkZ(room - 1), fkVX(room - 1), fkVY(room - 1), fkVZ(room - 1) : ReDim fkBank(room - 1), fkSeed(room - 1), fkFl(room - 1), fkDead(room - 1) : fkNF = CInt(Clamp(room \ 400, 12, 24))
End Sub
' Empties the sky and samples the whole height cache of the new land.
Public Sub FlockReset()
    fkN = 0 : fkT = 0 : gnAt = 0 : fkHT = 0 : fkSerial = 0 : For gnAt = 0 To 15 : born(gnAt) = 0 : Next : gnAt = 0 : FlockGround 65 * 65
End Sub
' FlockGround refreshes part of the coarse height cache (16 m cells), so craters and new land arrive within a second.
Public Sub FlockGround(n As Integer)
    Dim i As Integer
    For i = 1 To n : gnd(gnAt Mod 65, gnAt \ 65) = CSng(HeightAt((gnAt Mod 65) * 16 - 512, (gnAt \ 65) * 16 - 512)) : gnAt = (gnAt + 1) Mod (65 * 65) : Next
End Sub
' The cached ground height under a point, cheap enough for every drone.
Public Function FlockFloor(x As Double, z As Double) As Double
    Return gnd(CInt(Clamp((x + 512) * 0.0625, 0, 64)), CInt(Clamp((z + 512) * 0.0625, 0, 64)))
End Function
' Plan writes each flock's leader path for the current mood.
Sub Plan()
    Dim f As Integer
    For f = 0 To fkNF - 1
        ' three flocks share one path a little apart, so they braid into one great ribbon, funnel or cloud
        Dim grp As Integer = f \ 3 : Dim a As Double = grp * 6.28318 * 3 / fkNF : Dim h1 As Double = Hash2(grp, 3, 11) : Dim ring As Double = If(grp = 0, 10, 46 + 34 * h1) : Dim x As Double = fkPX + CosR(a + fkT * 0.035) * ring
        Dim z As Double = fkPZ + SinR(a + fkT * 0.035) * ring : Dim y As Double = Max(FlockFloor(x, z), fkPY) + 26 + 30 * Hash2(grp, 5, 11)
        par(f, 3) = CSng(34 + 24 * h1) : par(f, 4) = CSng(9 + 9 * Hash2(grp, 7, 11)) : par(f, 5) = CSng(30 + 22 * Hash2(grp, 9, 11)) : par(f, 6) = CSng(0.34 + 0.12 * h1) : par(f, 7) = CSng(a * 2.6 + (f Mod 3) * 0.42)
        par(f, 8) = CSng((CInt(Int(fkT / 15 + grp * 0.37)) + grp) Mod 4) : par(f, 9) = CSng(2.6 + 1.6 * Hash2(grp, 13, 11)) : par(f, 10) = CSng(4.5 + 4 * h1) : fkDive(f) = False
        If fkMood = 1 OrElse fkMood = 2 Then
            ' A vertical loop through the target: the flocks take turns, high on the far side, low through it.
            a = f * 6.28318 / fkNF : x = If(fkMood = 1, plX, fkPX) : z = If(fkMood = 1, plZ, fkPZ) : y = If(fkMood = 1, plY + 1.5, fkPY + 3) : par(f, 3) = CSng(62 + 38 * h1) : par(f, 4) = CSng(20 + 12 * Hash2(f, 7, 11))
            par(f, 5) = CSng(a + fkT * 0.02) : par(f, 6) = CSng(0.5 + 0.02 * (f Mod 3)) : par(f, 7) = CSng(f * 6.28318 / fkNF * 5) : par(f, 9) = 1.7 : par(f, 10) = 3.4 : fkDive(f) = CosR(fkT * par(f, 6) + par(f, 7)) > 0.45
        End If
        par(f, 0) = CSng(x) : par(f, 1) = CSng(y) : par(f, 2) = CSng(z)
    Next
End Sub
' FlockStep advances all drones by dt. Dead drones are squeezed out here, and the arrays end up in flock order.
Public Sub FlockStep()
    fkT += dt : FlockGround 80 : Plan
    ' a ring of spawn counts, one every 0.12 s: drones newer than the oldest entry are still young
    bornT += dt
    Dim i, k, n As Integer
    If bornT > 0.12 Then
        bornT = 0 : For k = 0 To 14 : born(k) = born(k + 1) : Next : born(15) = fkSerial
    End If
    fkHT = Max(0.0, fkHT - dt)
    Dim cnt(24) As Integer
    For i = 0 To fkN - 1
        If Not fkDead(i) Then cnt(fkFl(i) + 1) += 1
    Next
    For k = 1 To 24 : cnt(k) += cnt(k - 1) : Next : n = cnt(24)
    If n = 0 Then fkN = 0 : Exit Sub
    Dim nc As Integer = If(n < 3000, 1, 8) : Dim want As Integer = (((n + nc - 1) \ nc + 127) \ 128) * 128
    If nc <> chunks OrElse want > per OrElse want < per - 256 Then per = want : chunks = nc : ReDim row(chunks - 1, per * FK_ROW - 1)
    For i = 0 To fkN - 1
        If Not fkDead(i) Then
            k = cnt(fkFl(i)) : cnt(fkFl(i)) = k + 1
            Dim c0 As Integer = k \ per : Dim o As Integer = (k - c0 * per) * FK_ROW
            row(c0, o) = fkX(i) : row(c0, o + 1) = fkY(i) : row(c0, o + 2) = fkZ(i) : row(c0, o + 3) = fkVX(i) : row(c0, o + 4) = fkVY(i) : row(c0, o + 5) = fkVZ(i) : row(c0, o + 6) = fkSeed(i) * 32 + fkFl(i)
            row(c0, o + 7) = CSng(FlockFloor(fkX(i) + fkVX(i) * 0.5, fkZ(i) + fkVZ(i) * 0.5))
        End If
    Next
    Dim mood As Integer = fkMood : Dim clock As Double = fkT : Dim h As Double = Min(dt, 0.05) : Dim size As Integer = per : Dim total As Integer = n : Dim cx As Double = fkPX : Dim cy As Double = Max(fkPY, FlockFloor(fkPX, fkPZ) + fkR * 0.6)
    Dim cz As Double = fkPZ : Dim rad As Double = fkR : Dim bx As Double = fkRX : Dim bz As Double = fkRZ : Dim np As Integer = Max(1, fkNP) : Dim fresh As Integer = born(0) : Dim hx As Double = fkHX : Dim hy As Double = fkHY
    Dim hz As Double = fkHZ : Dim hr As Double = fkHR : Dim flee As Double = fkHT : Dim c As Integer
    Parallel For c = 0 To chunks - 1
        Dim m As Integer = Max(0, Min(size, total - c * size)) : Dim key(size) As Integer : Dim ord(size) As Integer : Dim st(1024) As Integer : Dim q, j, o, g, gx, gy, gz, b, e, t, seen, found As Integer
        ' counting sort of this chunk into 6 m cells
        For j = 0 To m - 1 : o = j * FK_ROW : g = (CInt(Int(row(c, o) * 0.1667)) * 73 + CInt(Int(row(c, o + 1) * 0.1667)) * 179 + CInt(Int(row(c, o + 2) * 0.1667)) * 283 + (CInt(row(c, o + 6)) And 31) * 397) And 1023 : key(j) = g : st(g) += 1 : Next
        For g = 1 To 1024 : st(g) += st(g - 1) : Next : For j = m - 1 To 0 Step -1 : g = key(j) : st(g) -= 1 : ord(st(g)) = j : Next
        For q = 0 To m - 1
            j = ord(q) : o = j * FK_ROW
            Dim x As Double = row(c, o) : Dim y As Double = row(c, o + 1) : Dim z As Double = row(c, o + 2) : Dim vx As Double = row(c, o + 3) : Dim vy As Double = row(c, o + 4) : Dim vz As Double = row(c, o + 5)
            Dim id As Integer = CInt(row(c, o + 6)) : Dim seed As Integer = id \ 32 : Dim f As Integer = id And 31 : Dim s As Double = (seed * 40503 And 65535) / 65536.0 : Dim s2 As Double = (seed * 25717 And 65535) / 65536.0
            Dim temper As Double = 0.8 + 0.4 * ((seed * 9973 And 1023) / 1023.0) : Dim tx, ty, tz, wx, wy, wz, vmax, pull As Double
            vmax = 34 * temper : pull = 1.9
            If mood = 4 Then
                Dim p As Integer = seed Mod np : Dim lay As Integer = (seed \ np) Mod 4
                tx = cx + bx * (fkTX(p) + (s - 0.5) * rad * 0.096) - bz * (lay * 2.2 + SinR(clock * 2.3 + s * 40) * 0.25) : ty = cy + fkTY(p) + (s2 - 0.5) * rad * 0.096 + SinR(clock * 1.7 + s2 * 40) * 0.2
                tz = cz + bz * (fkTX(p) + (s - 0.5) * rad * 0.096) + bx * (lay * 2.2 + SinR(clock * 2.3 + s * 40) * 0.25) : wx = 0 : wy = 0 : wz = 0 : pull = 2.2 : vmax = 70
            ElseIf mood = 3 Then
                Dim band As Integer = seed Mod 7 : Dim lat As Double = (band - 3) * 0.36 + (s2 - 0.5) * 0.16 + SinR(clock * 0.8 + band) * 0.08 : Dim spin As Double = If((band And 1) = 0, 1.0, -0.8) * (0.55 + band * 0.04)
                Dim lon As Double = s * 6.28318 + clock * spin : Dim rr As Double = rad * (1 + 0.1 * SinR(lon * 3 + clock * 2 + band))
                tx = cx + CosR(lon) * CosR(lat) * rr : ty = fkPY + SinR(lat) * rr : tz = cz + SinR(lon) * CosR(lat) * rr : wx = -SinR(lon) * CosR(lat) * rr * spin : wy = 0 : wz = CosR(lon) * CosR(lat) * rr * spin : pull = 1.8 : vmax = 46 * temper
            Else
                Dim w As Double = par(f, 6) : Dim tau As Double = clock - s * par(f, 9) : Dim th As Double = w * tau + par(f, 7) : Dim dx, dz As Double
                If mood = 0 Then
                    tx = par(f, 0) + par(f, 3) * SinR(th) + par(f, 3) * 0.3 * SinR(th * 2.3 + 1) : ty = par(f, 1) + par(f, 4) * SinR(th * 1.7 + par(f, 7)) : tz = par(f, 2) + par(f, 5) * CosR(th)
                    dx = par(f, 3) * CosR(th) * w + par(f, 3) * 0.69 * CosR(th * 2.3 + 1) * w : dz = -par(f, 5) * SinR(th) * w : wy = par(f, 4) * CosR(th * 1.7 + par(f, 7)) * 1.7 * w
                Else
                    Dim ex As Double = CosR(par(f, 5)) : Dim ez As Double = SinR(par(f, 5)) : Dim side As Double = par(f, 4) * SinR(th * 2)
                    tx = par(f, 0) + ex * par(f, 3) * SinR(th) - ez * side : ty = par(f, 1) + par(f, 4) * 1.5 * (1 - CosR(th)) : tz = par(f, 2) + ez * par(f, 3) * SinR(th) + ex * side
                    dx = (ex * par(f, 3) * CosR(th) - ez * par(f, 4) * 2 * CosR(th * 2)) * w : dz = (ez * par(f, 3) * CosR(th) + ex * par(f, 4) * 2 * CosR(th * 2)) * w : wy = par(f, 4) * 1.5 * SinR(th) * w : vmax = 52 * temper : pull = 1.7
                End If
                wx = dx : wz = dz
                Dim il As Double = 1 / (Sqr(dx * dx + dz * dz) + 0.01) : Dim lx As Double = -dz * il : Dim lz As Double = dx * il : Dim wd As Double = par(f, 10) * (1 + 0.35 * SinR(s * 9 - clock * 1.9))
                Dim shape As Integer = If(mood = 0, CInt(par(f, 8)), 1) : Dim u, v As Double
                If shape = 0 Then ' twisting ribbon
                    Dim tw As Double = s * 7 + clock * 0.7
                    u = (s2 - 0.5) * wd * 3 * CosR(tw) : v = (s2 - 0.5) * wd * 3 * SinR(tw) + (temper - 1) * 3
                ElseIf shape = 1 Then ' funnel
                    Dim an As Double = s2 * 6.28318 + clock * 2.2 + s * 9 : Dim fr As Double = wd * (0.12 + s * If(mood = 0, 1.25, 1.0))
                    u = CosR(an) * fr : v = SinR(an) * fr
                ElseIf shape = 2 Then ' breathing ball
                    Dim an2 As Double = s2 * 6.28318 + clock * 0.9 : Dim br As Double = wd * 1.25 * Sqr((temper - 0.8) * 2.5)
                    u = CosR(an2) * br : v = SinR(an2) * br * 0.75
                Else ' rolling sheet
                    u = (s2 - 0.5) * wd * 4.2 : v = SinR(s * 11 - clock * 2.6 + s2 * 5) * 5 + (temper - 1) * 2.5
                End If
                tx += lx * u : ty += v : tz += lz * u
            End If
            ' neighbours from the eight nearest cells: separation, alignment, cohesion (at most 7 of 28 looked at)
            gx = CInt(Int(x * 0.1667 - 0.5)) : gy = CInt(Int(y * 0.1667 - 0.5)) : gz = CInt(Int(z * 0.1667 - 0.5))
            Dim sx As Double = 0 : Dim sy As Double = 0 : Dim sz As Double = 0 : Dim ax As Double = 0 : Dim ay As Double = 0 : Dim az As Double = 0 : Dim mx As Double = 0 : Dim my As Double = 0 : Dim mz As Double = 0
            seen = 0 : found = 0
            For b = 0 To 7
                g = ((gx + (b And 1)) * 73 + (gy + (b \ 2 And 1)) * 179 + (gz + b \ 4) * 283 + f * 397) And 1023 : e = Min(st(g + 1), st(g) + 9) - 1
                For t = st(g) To e
                    Dim n2 As Integer = ord(t) * FK_ROW : Dim rx As Double = x - row(c, n2) : Dim ry As Double = y - row(c, n2 + 1) : Dim rz As Double = z - row(c, n2 + 2) : Dim d2 As Double = rx * rx + ry * ry + rz * rz
                    If d2 < 36 AndAlso d2 > 0.000001 Then
                        Dim push As Double = Max(0.0, 9 - d2) / (d2 + 0.4)
                        sx += rx * push : sy += ry * push : sz += rz * push : ax += row(c, n2 + 3) : ay += row(c, n2 + 4) : az += row(c, n2 + 5) : mx -= rx : my -= ry : mz -= rz : found += 1
                    End If
                Next
                seen += e - st(g) + 1 : If found >= 7 OrElse seen >= 28 Then Exit For
            Next
            ' steer towards the wanted velocity, then add the neighbour rules
            Dim dvx As Double = wx + (tx - x) * pull - vx : Dim dvy As Double = wy + (ty - y) * pull - vy : Dim dvz As Double = wz + (tz - z) * pull - vz : Dim acc As Double = If(mood = 4, 5.0, 2.6) * temper * If(seed >= fresh, 0.3, 1.0)
            Dim nx As Double = dvx * acc : Dim ny As Double = dvy * acc : Dim nz As Double = dvz * acc
            If found > 0 Then
                Dim inv As Double = 1.0 / found : Dim soc As Double = If(mood = 4, 0.15, 1.0)
                nx += (sx * 9 + (ax * inv - vx) * 2.2 + mx * inv * 0.7) * soc : ny += (sy * 9 + (ay * inv - vy) * 2.2 + my * inv * 0.7) * soc : nz += (sz * 9 + (az * inv - vz) * 2.2 + mz * inv * 0.7) * soc
            End If
            Dim lift As Double = row(c, o + 7) + 5 + s2 * 3 - y
            If lift > 0 AndAlso (mood <> 1 OrElse lift > 3.5) Then ny += lift * 14
            If mood = 1 AndAlso (seed Mod 17) = 0 AndAlso fkDive(f) Then ' rammers go for the tank itself
                nx = (plX - x) * 5 - vx * 2 : ny = (plY - y) * 5 - vy * 2 : nz = (plZ - z) * 5 - vz * 2 : vmax = 48
            End If
            Dim amax As Double = If(mood = 4, 140.0, 75.0)
            If flee > 0 Then ' a blast keeps its hole open for a moment
                Dim ox As Double = x - hx : Dim oy As Double = y - hy : Dim oz As Double = z - hz : Dim od As Double = Sqr(ox * ox + oy * oy + oz * oz) + 0.1
                If od < hr Then
                    Dim shove As Double = (hr - od) / hr * flee * 260 / od
                    nx = nx * 0.15 + ox * shove : ny = ny * 0.15 + oy * shove : nz = nz * 0.15 + oz * shove : amax = 220 : vmax = 60
                End If
            End If
            Dim al As Double = Sqr(nx * nx + ny * ny + nz * nz)
            If al > amax Then nx *= amax / al : ny *= amax / al : nz *= amax / al
            vx += nx * h : vy += ny * h : vz += nz * h
            If mood = 4 Then
                Dim damp As Double = 1 / (1 + h * 1.5)
                vx *= damp : vy *= damp : vz *= damp
            End If
            Dim sp As Double = Sqr(vx * vx + vy * vy + vz * vz) + 0.0001 : Dim vmin As Double = If(mood = 4, 0.0, 9.0) : Dim k2 As Double = Clamp(sp, vmin, vmax) / sp
            vx *= k2 : vy *= k2 : vz *= k2 : row(c, o) = CSng(x + vx * h) : row(c, o + 1) = CSng(y + vy * h) : row(c, o + 2) = CSng(z + vz * h) : row(c, o + 3) = CSng(vx) : row(c, o + 4) = CSng(vy) : row(c, o + 5) = CSng(vz)
            ' bank from the sideways part of the steering
            row(c, o + 7) = CSng(Clamp((nz * vx - nx * vz) / (Sqr(vx * vx + vz * vz) + 0.5) * 0.028, -1.1, 1.1))
        Next
    Next
    For k = 0 To n - 1
        Dim c1 As Integer = k \ per : Dim o1 As Integer = (k - c1 * per) * FK_ROW
        fkX(k) = row(c1, o1) : fkY(k) = row(c1, o1 + 1) : fkZ(k) = row(c1, o1 + 2) : fkVX(k) = row(c1, o1 + 3) : fkVY(k) = row(c1, o1 + 4) : fkVZ(k) = row(c1, o1 + 5) : fkSeed(k) = CInt(row(c1, o1 + 6)) \ 32 : fkFl(k) = CInt(row(c1, o1 + 6)) And 31
        fkBank(k) = row(c1, o1 + 7) : fkDead(k) = False
    Next
    fkN = n
End Sub
