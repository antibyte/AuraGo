' EISENFLUT - swarm.bas: thousands of drones, each one steered on its own (flock.bas). Spawning, moods, the text
' font, hits and blasts, rams and bolts, and one dynamic mesh with four levels of detail.
Import state
Import maths
Import flock
Import fx
Import sfx
Import shots
Public Dim swN, swMax As Integer ' drones alive and room for drones
Public Dim swHX, swHY, swHZ As Double ' where SwarmHit struck
Dim pops, gridOk, mesh, texBody, texEye As Integer
Dim ramCD, boltT, sting As Double
Dim gStart(4096) As Integer
Dim gIdx(), gKey() As Integer
' 5 x 7 glyphs, one base-32 digit per row: A-Z, 0-9, dash
Dim font As String = "EHHVHHHUHHUHHUEHGGGHEUHHHHHUVGGUGGVVGGUGGGEHGNHHFHHHVHHHE44444E72222ICHIKOKIHGGGGGGVHRLLHHHHHPLJHHEHHHHHEUHHUGGGEHHHLIDUHHUKIHFGGE11UV444444HHHHHHEHHHHHA4HHHLLLAHHA4AHHHHHA444V1248GVEHJLPHE4C4444EEH1248VV2421HE26AIV22VGU11HE68GUHHEV124888EHHEHHEEHHF12C000V000"
Dim lod0 As String = "44 44 0 0.01 0.82 0.62 0 0 0.27 0.06 0.19 0 -0.27 0.02 0.12 0.06 0 0.27 0.02 0.12 0.06 0 0 -0.22 0.08 0.06 0 0 0.06 -0.66 0.19 0 -0.22 0.02 0.36 0.31 0 -0.2 0.01 -0.34 0.06 0 -0.62 0.09 -0.02 0.19 0.5 -1 -0.02 0.12 0.31 0.85 -1.16 -0.14 -0.52 0.44 1.2 -0.9 -0.03 0.12 0.31 0.8 -1.03 -0.04 0.12 0.31 0.85 -1.02 -0.06 0.62 0.44 0.9 -0.1 0.08 -0.36 0.19 0 -0.42 0.42 -0.9 0.44 0 -0.07 0.05 -0.66 0.06 0 -0.12 -0.08 0.42 0.31 0 -0.22 -0.14 0.24 0.06 0 -0.12 -0.17 0.24 0.06 0 -0.15 -0.13 1.02 0.62 0 0.22 0.02 0.36 0.31 0 0.2 0.01 -0.34 0.06 0 0.62 0.09 -0.02 0.19 0.5 1 -0.02 0.12 0.31 0.85 1.16 -0.14 -0.52 0.44 1.2 0.9 -0.03 0.12 0.31 0.8 1.03 -0.04 0.12 0.31 0.85 1.02 -0.06 0.62 0.44 0.9 0.1 0.08 -0.36 0.19 0 0.42 0.42 -0.9 0.44 0 0.07 0.05 -0.66 0.06 0 0.12 -0.08 0.42 0.31 0 0.22 -0.14 0.24 0.06 0 0.12 -0.17 0.24 0.06 0 0.15 -0.13 1.02 0.62 0 -0.15 0.07 0.56 0.92 0 0.15 0.07 0.56 0.92 0 0 0.17 0.45 0.92 0 0 0.06 0.78 0.92 0 -0.11 0.05 -0.6 0.92 0 0.11 0.05 -0.6 0.92 0 0 0.15 -0.56 0.92 0 0 0.05 -0.86 0.92 0 0 1 3 0 2 1 1 5 3 1 2 5 0 3 4 0 4 2 4 3 5 4 5 2 6 9 8 9 10 8 10 7 8 7 6 8 6 10 9 6 7 10 11 12 13 11 13 12 14 15 16 14 16 15 17 20 18 18 20 19 19 20 17 17 18 19 21 23 24 24 23 25 25 23 22 22 23 21 21 24 25 21 25 22 26 27 28 26 28 27 29 30 31 29 31 30 32 33 35 33 34 35 34 32 35 32 34 33 36 39 37 37 39 38 38 39 36 36 37 38 40 41 43 41 42 43 42 40 43 40 42 41"
Dim lod1 As String = "6 8 0 0.02 0.95 0.77 0 -1.12 -0.08 -0.4 0.31 1 1.12 -0.08 -0.4 0.31 1 0 0.3 -0.02 0.19 0 0 -0.2 0 0.06 0 0 0.05 -0.6 0.77 0 0 3 2 0 1 3 3 5 2 3 1 5 0 2 4 0 4 1 4 2 5 4 5 1"
Dim lod2 As String = "4 4 0 0 1 0.76 0 -1.1 -0.05 -0.45 0.06 1 1.1 -0.05 -0.45 0.06 1 0 0.32 -0.25 0.19 0 0 1 3 0 3 2 0 2 1 1 2 3" : Dim lod3 As String = "3 1 0 0 1 0.75 0 -1.15 0 -0.45 0.06 1 1.15 0 -0.45 0.06 1 0 1 2"
' drone models: vertex = right, up, forward, u (dark 0.06 to glow 0.9), wing beat; triangle = a, b, c
Dim mv(63, 4) As Single
Dim mt(79, 2) As Integer
Dim vFirst(3), vCount(3), tFirst(3), tCount(3), made(63) As Integer
' Reserves the arrays once; call KitInit and TerrainInit first.
Public Sub SwarmInit(room As Integer)
    swMax = room : FlockRoom room : ReDim gIdx(room - 1), gKey(room - 1) : Models : SwarmReset
End Sub
' Removes every drone and its mesh.
Public Sub SwarmReset()
    swN = 0 : sting = 0 : gridOk = 0 : fkMood = 0 : fkPX = 0 : fkPY = 60 : fkPZ = 0 : fkR = 170 : FlockReset : If mesh <> 0 Then FreeEntity mesh
    mesh = 0
End Sub
' SwarmSpawn lets n drones pour out of a point, a fountain that the flocks then take over.
Public Sub SwarmSpawn(n As Integer, x As Double, y As Double, z As Double)
    Dim i, k As Integer
    For k = 1 To Min(n, fkCap - fkN)
        i = fkN
        Dim a As Double = Rn() * 6.28318 : Dim s As Double = Rn()
        fkX(i) = CSng(x + CosR(a) * s * 3): fkY(i) = CSng(y + Rn() * 3): fkZ(i) = CSng(z + SinR(a) * s * 3) : fkVX(i) = CSng(CosR(a) * s * 24): fkVY(i) = CSng(12 + Rn() * 22): fkVZ(i) = CSng(SinR(a) * s * 24) : fkSeed(i) = fkSerial And 524287
        fkFl(i) = (fkSerial \ 24) Mod fkNF : fkBank(i) = 0: fkDead(i) = False : fkSerial += 1 : fkN += 1 : swN += 1
    Next
    gridOk = 0
End Sub
' SwarmMood tells the flocks what to do: 0 roam around the point, 1 hunt the tank, 2 attack the point,
' 3 orbit the point as a shell of radius r, 4 write text in the air at the point (r is the letter height).
Public Sub SwarmMood(mode As Integer, x As Double, y As Double, z As Double, r As Double, Optional text As String = "")
    fkMood = mode: fkPX = x: fkPY = y: fkPZ = z: fkR = r : If mode <> 4 Then Exit Sub
    ' the baseline runs along the camera's right, so the word faces whoever asked for it
    fkRX = 1: fkRZ = 0 : If Abs(rX) + Abs(rZ) > 0.5 Then fkRX = rX: fkRZ = rZ
    Dim i, row, col, g, bits, mask As Integer : Dim px As Double = r / 7 : Dim left As Double = -(Len(text) * 6 - 2) * 0.5
    fkNP = 0
    For i = 1 To Len(text)
        g = InStr("ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-", UCase(Mid(text, i, 1))) - 1
        If g >= 0 Then
            For row = 0 To 6
                bits = InStr("0123456789ABCDEFGHIJKLMNOPQRSTUV", Mid(font, g * 7 + row + 1, 1)) - 1 : mask = 16
                For col = 0 To 4
                    If (bits And mask) <> 0 AndAlso fkNP < 512 Then fkTX(fkNP) = CSng((left + (i - 1) * 6 + col) * px) : fkTY(fkNP) = CSng((3 - row) * px) : fkNP += 1
                    mask \= 2
                Next
            Next
        End If
    Next
End Sub
' Burst removes drone i (the next step closes the gap); reward counts it as the player's kill.
Sub Burst(i As Integer, scored As Boolean)
    fkDead(i) = True : swN -= 1 : If scored Then kDrone += 1 : Reward 10, If(Rn() < 0.2, 1, 0)
    pops += 1 : If pops <= 60 Then Pop fkX(i), fkY(i), fkZ(i), fkVX(i), fkVY(i), fkVZ(i)
    If pops <= 3 Then Sfx X_POP, fkX(i), fkY(i), fkZ(i)
End Sub
' SwarmStep steers every drone, then lets rammers burst on their target and the diving flocks fire.
Public Sub SwarmStep()
    pops = 0 : FlockStep : swN = fkN : gridOk = 0 : If fkMood <> 1 AndAlso fkMood <> 2 Then Exit Sub
    Dim hurt As Double = 0.45 + 0.3 * hard : Dim i, tries As Integer
    ramCD -= dt
    Dim tx As Double = If(fkMood = 1, plX, fkPX) : Dim ty As Double = If(fkMood = 1, plY, fkPY + 3) : Dim tz As Double = If(fkMood = 1, plZ, fkPZ) : Dim reach As Double = If(fkMood = 1, 3.4, 6.0) : Dim every As Integer = If(fkMood = 1, 17, 11)
    For i = 0 To fkN - 1
        If fkSeed(i) Mod every = 0 AndAlso fkDive(fkFl(i)) AndAlso Abs(fkX(i) - tx) < reach AndAlso Abs(fkZ(i) - tz) < reach AndAlso Abs(fkY(i) - ty) < reach Then
            If ramCD <= 0 AndAlso (plAlive OrElse fkMood = 2) Then
                ramCD = 0.22 : If fkMood = 1 Then HurtPlayer hurt, fkX(i), fkZ(i) Else sting += hurt
                Burst i, False
            End If
        End If
    Next
    boltT -= dt
    Do While boltT <= 0 AndAlso tries < 24 AndAlso fkN > 0
        i = CInt(Int(Rn() * fkN))
        Dim d As Double = Dist3(fkX(i) - tx, fkY(i) - ty, fkZ(i) - tz)
        tries += 1
        If Not fkDead(i) AndAlso fkDive(fkFl(i)) AndAlso d > 14 AndAlso d < 110 Then
            boltT += 1 / ((3 + hard * 2.5) * Clamp(swN / 600, 0.3, 1)) : If fkMood = 2 Then sting += 0.4
            ShotAt 0, fkX(i), fkY(i), fkZ(i), tx + RnR(-2.5, 2.5), ty + RnR(-0.5, 1.5), tz + RnR(-2.5, 2.5), 70, hurt * 1.6
        End If
    Loop
    boltT = Max(boltT, 0.0)
End Sub
' SwarmSting returns and clears the damage that the flocks have done to the point they attack (mood 2).
Public Function SwarmSting() As Double
    Dim s As Double = sting
    sting = 0 : Return s
End Function
' SwarmBlast destroys the drones within r of a point and returns how many there were; near survivors are thrown.
Public Function SwarmBlast(x As Double, y As Double, z As Double, r As Double) As Integer
    Dim i, n As Integer
    If r >= 4 AndAlso (r * 2.2 >= fkHR OrElse fkHT < 0.3) Then fkHX = x: fkHY = y: fkHZ = z: fkHR = r * 2.2: fkHT = 1
    For i = 0 To fkN - 1
        Dim ex As Double = fkX(i) - x : Dim ey As Double = fkY(i) - y : Dim ez As Double = fkZ(i) - z : Dim d2 As Double = ex * ex + ey * ey + ez * ez
        If d2 < r * r * 5 AndAlso Not fkDead(i) Then
            If d2 < r * r Then
                n += 1 : Burst i, True
            ElseIf r >= 4 Then
                Dim k As Double = 34 / (Sqr(d2) + 0.5)
                fkVX(i) = CSng(fkVX(i) + ex * k): fkVY(i) = CSng(fkVY(i) + ey * k): fkVZ(i) = CSng(fkVZ(i) + ez * k)
            End If
        End If
    Next
    Return n
End Function
' Hash bucket of an 8 m cell; far cells may share one, so callers still test distances.
Function CellKey(ix As Integer, iy As Integer, iz As Integer) As Integer
    Return (ix * 73 + iy * 179 + iz * 283) And 4095
End Function
' Grid counting-sorts the drones into 8 m cells, once per frame and only when somebody asks.
Sub Grid()
    If gridOk = 1 Then Exit Sub
    gridOk = 1
    Dim i, k As Integer
    For k = 0 To 4096 : gStart(k) = 0 : Next : For i = 0 To fkN - 1 : k = CellKey(CInt(Int(fkX(i) * 0.125)), CInt(Int(fkY(i) * 0.125)), CInt(Int(fkZ(i) * 0.125))) : gKey(i) = k : gStart(k) += 1 : Next
    For k = 1 To 4096 : gStart(k) += gStart(k - 1) : Next : For i = fkN - 1 To 0 Step -1 : k = gKey(i) : gStart(k) -= 1 : gIdx(gStart(k)) = i : Next
End Sub
' SwarmHit is the first drone within r of the line from 1 to 2, or -1; swHX, swHY, swHZ is the place.
Public Function SwarmHit(x1 As Double, y1 As Double, z1 As Double, x2 As Double, y2 As Double, z2 As Double, r As Double) As Integer
    Grid
    Dim dx As Double = x2 - x1 : Dim dy As Double = y2 - y1 : Dim dz As Double = z2 - z1 : Dim il As Double = 1 / (dx * dx + dy * dy + dz * dz + 0.000001) : Dim bt As Double = 2
    ' walk the line in pieces of at most 6 m and look at the cells around each piece
    Dim steps As Integer = CInt(Int(Sqr(1 / il) / 6)) + 1 : Dim s, ix, iy, iz, j As Integer : Dim best As Integer = -1
    For s = 0 To steps - 1
        Dim ax As Double = x1 + dx * s / steps : Dim ay As Double = y1 + dy * s / steps : Dim az As Double = z1 + dz * s / steps : Dim bx As Double = ax + dx / steps : Dim by As Double = ay + dy / steps : Dim bz As Double = az + dz / steps
        For ix = CInt(Int((Min(ax, bx) - r) * 0.125)) To CInt(Int((Max(ax, bx) + r) * 0.125))
            For iy = CInt(Int((Min(ay, by) - r) * 0.125)) To CInt(Int((Max(ay, by) + r) * 0.125))
                For iz = CInt(Int((Min(az, bz) - r) * 0.125)) To CInt(Int((Max(az, bz) + r) * 0.125))
                    Dim k As Integer = CellKey(ix, iy, iz)
                    For j = gStart(k) To gStart(k + 1) - 1
                        Dim i As Integer = gIdx(j) : Dim t As Double = Clamp(((fkX(i) - x1) * dx + (fkY(i) - y1) * dy + (fkZ(i) - z1) * dz) * il, 0, 1)
                        If t < bt AndAlso Not fkDead(i) Then
                            If Dist3(x1 + dx * t - fkX(i), y1 + dy * t - fkY(i), z1 + dz * t - fkZ(i)) <= r Then bt = t: best = i
                        End If
                    Next
                Next
            Next
        Next
        If best >= 0 Then Exit For
    Next
    If best >= 0 Then swHX = fkX(best): swHY = fkY(best): swHZ = fkZ(best)
    Return best
End Function
' SwarmClump finds the k-th dense group of drones in front of the camera within d metres (0 finds the densest).
' It returns False when there is none; swHX, swHY, swHZ is its middle.
Public Function SwarmClump(k As Integer, d As Double) As Boolean
    Grid
    Dim px(15), py(15), pz(15) As Double : Dim found, b, j, best As Integer
    For found = 0 To Min(k, 15)
        best = 1
        For b = 0 To 4095
            If gStart(b + 1) - gStart(b) > best Then
                Dim i As Integer = gIdx(gStart(b)) : Dim x As Double = fkX(i) : Dim y As Double = fkY(i) : Dim z As Double = fkZ(i) : Dim ahead As Double = (x - camX) * fX + (y - camY) * fY + (z - camZ) * fZ
                If ahead > 4 AndAlso ahead < d AndAlso Dist3(x - camX, y - camY, z - camZ) < ahead * 1.5 AndAlso Not fkDead(i) Then
                    Dim clear As Boolean = True
                    For j = 0 To found - 1
                        If Dist3(x - px(j), y - py(j), z - pz(j)) < 18 Then clear = False
                    Next
                    If clear Then best = gStart(b + 1) - gStart(b): px(found) = x: py(found) = y: pz(found) = z
                End If
            End If
        Next
        If best = 1 Then Return False
    Next
    swHX = px(found - 1): swHY = py(found - 1): swHZ = pz(found - 1) : Return True
End Function
' Models unpacks the four levels of detail and paints the two palettes: body colour and glow, one row per mood.
Sub Models()
    Dim l, i, j, k, nv, nt, x, y As Integer
    For l = 0 To 3
        Dim w() As String = Split(If(l = 0, lod0, If(l = 1, lod1, If(l = 2, lod2, lod3))), " ")
        vCount(l) = CInt(Val(w(0))): tCount(l) = CInt(Val(w(1))) : vFirst(l) = nv: tFirst(l) = nt : k = 2 : For i = nv To nv + vCount(l) - 1 : For j = 0 To 4 : mv(i, j) = CSng(Val(w(k))): k += 1 : Next : Next
        For i = nt To nt + tCount(l) - 1 : For j = 0 To 2 : mt(i, j) = CInt(Val(w(k))): k += 1 : Next : Next : nv += vCount(l)
        nt += tCount(l)
    Next
    If texBody <> 0 Then Exit Sub
    Dim a As Integer = CreateImage(64, 32) : Dim e As Integer = CreateImage(64, 32)
    For y = 0 To 31
        Dim glow As Integer = If(y < 8, RGB(255, 104, 20), If(y < 16, RGB(255, 36, 14), If(y < 24, RGB(120, 232, 255), RGB(178, 70, 255))))
        For x = 0 To 63
            Dim body As Integer = If(x < 8, RGB(24, 24, 29), If(x < 16, RGB(44, 46, 56), If(x < 24, RGB(86, 90, 102), If(x < 32, RGB(96, 50, 30), RGB(30, 26, 30)))))
            SetPixel a, x, y, body : SetPixel e, x, y, If(x >= 46, glow, If(y >= 16 AndAlso y < 24, RGB(34, 96, 118), RGB(0, 0, 0)))
        Next
    Next
    texBody = CreateTexture(a) : texEye = CreateTexture(e) : FreeImage a : FreeImage e
End Sub
' SwarmDraw builds this frame's drones: only those in view, with fewer triangles the further they are.
Public Sub SwarmDraw()
    Dim old As Integer = mesh
    mesh = CreateMesh()
    Dim i, v, t, l, base, near As Integer : Dim k As Double = SinR(camFov * D2R * 0.5) / CosR(camFov * D2R * 0.5) : Dim wide As Double = k * SW / SH : Dim detail As Double = Clamp(4000 / (swN + 1), 0.45, 1) * If(quality > 1, 1.0, 0.5)
    For i = 0 To fkN - 1
        If Not fkDead(i) Then
            Dim x As Double = fkX(i) : Dim y As Double = fkY(i) : Dim z As Double = fkZ(i) : Dim cx As Double = x - camX : Dim cy As Double = y - camY : Dim cz As Double = z - camZ : Dim ahead As Double = cx * fX + cy * fY + cz * fZ
            ' Nothing right in front of the lens: it would only show as a big black triangle.
            If cam = 0 OrElse (ahead > -2 AndAlso cx * cx + cy * cy + cz * cz > 64 AndAlso Abs(cx * rX + cy * rY + cz * rZ) < ahead * wide + 4 AndAlso Abs(cx * uX + cy * uY + cz * uZ) < ahead * k + 4) Then
                Dim dist As Double = cx * cx + cy * cy + cz * cz
                l = If(dist < 400 OrElse (dist < 2000 * detail AndAlso near < 100), 0, If(dist < 2500 OrElse dist < 4900 * detail, 1, If(dist < 16900 * detail, 2, 3))) : If l = 0 Then near += 1
                Dim seed As Integer = fkSeed(i) : Dim fx As Double = fkVX(i) : Dim fy As Double = fkVY(i) : Dim fz As Double = fkVZ(i) : Dim bank As Double = fkBank(i)
                Dim row As Double = If(fkDive(fkFl(i)), 0.625, 0.875) ' v of the mood row: roam, dive, write, shell
                If fkMood = 3 Then row = 0.125
                If fkMood = 4 Then
                    ' show the wings to the reader: nose up, back towards the camera side of the text
                    Dim nx As Double = -fkRZ : Dim nz As Double = fkRX
                    fx = fx * 0.04 + SinR(seed * 1.7 + fkT) * 0.25 : fz = fz * 0.04 : fy = 1 : bank = SinR(seed * 2.3 + fkT * 2.6) * 0.5 : fx -= nx * 0.15 : fz -= nz * 0.15 : row = 0.375
                End If
                Dim il As Double = 1 / (Sqr(fx * fx + fy * fy + fz * fz) + 0.0001)
                fx *= il: fy *= il: fz *= il
                Dim sx As Double = -fz : Dim sz As Double = fx
                If fkMood = 4 Then sx = fkRX: sz = fkRZ
                il = 1 / (Sqr(sx * sx + sz * sz) + 0.0001) : sx *= il: sz *= il
                Dim upX As Double = -sz * fy : Dim upY As Double = sz * fx - sx * fz : Dim upZ As Double = sx * fy : Dim cr As Double = 1 / Sqr(1 + bank * bank) : Dim size As Double = 0.58 + (seed And 31) * 0.0055
                size *= If(fkMood = 4, 0.8, If(l >= 2, l * 0.78, 1.0))
                Dim sr As Double = -bank * cr : Dim ax As Double = (sx * cr + upX * sr) * size : Dim ay As Double = upY * sr * size : Dim az As Double = (sz * cr + upZ * sr) * size : Dim bx As Double = (upX * cr - sx * sr) * size
                Dim by As Double = upY * cr * size : Dim bz As Double = (upZ * cr - sz * sr) * size
                fx *= size: fy *= size: fz *= size
                Dim flap As Double = SinR(fkT * (7 + (seed And 3)) + seed * 0.7) * 0.2
                For v = vFirst(l) To vFirst(l) + vCount(l) - 1
                    Dim p As Double = mv(v, 0) : Dim q As Double = mv(v, 1) + flap * mv(v, 4) : Dim s As Double = mv(v, 2)
                    made(v - vFirst(l)) = AddVertex(mesh, x + ax * p + bx * q + fx * s, y + ay * p + by * q + fy * s, z + az * p + bz * q + fz * s, mv(v, 3), row)
                Next
                If l = 3 Then ' one triangle, wound towards the side the camera sees
                    If cx * bx + cy * by + cz * bz < 0 Then AddTriangle mesh, made(0), made(1), made(2) Else AddTriangle mesh, made(0), made(2), made(1)
                Else
                    For t = tFirst(l) To tFirst(l) + tCount(l) - 1 : AddTriangle mesh, made(mt(t, 0)), made(mt(t, 1)), made(mt(t, 2)) : Next
                End If
                base += tCount(l)
            End If
        End If
    Next
    nTri += base : EntityTexture mesh, texBody, "color" : EntityTexture mesh, texEye, "emissive" : EntityEmissive mesh, RGB(255, 255, 255), If(fkMood = 4, 4.0, 3.0) : EntityPBR mesh, 0.3, 0.62 : EntityFlat mesh, True
    EntityShadow mesh, quality > 0, False : If old <> 0 Then FreeEntity old
End Sub
