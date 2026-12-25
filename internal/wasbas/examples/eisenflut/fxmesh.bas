' EISENFLUT - fxmesh.bas (owner: combat): the camera-facing shapes of the effect meshes: strips and discs of
' glow (palette UVs), bands on the ground, soft smoke puffs and soft halos. fx.bas owns the meshes and what flies.
Import state
Import maths
Import kit
Import terrain

Public Dim texSmoke, texHalo As Integer ' four soft puffs; eight soft glow discs, one per palette colour
Dim cov(65, 65), sha(65, 65), joinV As Double
Dim joinN As Integer

' Paints one cell of a texture: cov is the coverage and sha the grey. Images know only solid and empty pixels, so
' error diffusion turns coverage into fine grain, which the texture filter melts into a soft edge.
Sub Cell(im As Integer, x0 As Integer, y0 As Integer, n As Integer, tint As Integer)
    Dim x, y, i, j, g As Integer
    Dim u, w, p, e As Double
    Dim row(n + 2) As Double
    For y = 0 To n - 1
        w = (y + 0.5) * 64 / n : j = CInt(Int(w)) : w -= j : e = 0
        For x = 0 To n - 1
            u = (x + 0.5) * 64 / n : i = CInt(Int(u)) : u -= i
            p = (cov(i, j) * (1 - u) + cov(i + 1, j) * u) * (1 - w) + (cov(i, j + 1) * (1 - u) + cov(i + 1, j + 1) * u) * w
            p += e + row(x + 1) : e = If(p > 0.42 + 0.16 * Rn(), 1.0, 0.0)
            If e > 0 Then
                If tint < 0 Then g = CInt(255 * (sha(i, j) * (1 - u) + sha(i + 1, j) * u)) : SetPixel im, x0 + x, y0 + y, RGB(g, g, g) Else SetPixel im, x0 + x, y0 + y, tint
            End If
            e = p - e : row(x + 1) = e * 0.32 : row(x) += e * 0.2 : e *= 0.44
        Next
    Next
End Sub

' Paints the soft textures.
Public Sub FmInit()
    Dim im, k, x, y, n As Integer
    Dim u, w, d, f As Double
    Dim st As Integer = If(tiny, 11, 1) : n = If(tiny, 8, 512) : im = CreateImage(n * 2, n * 2)
    For k = 0 To 3
        For y = 0 To 65 Step st
            For x = 0 To 65 Step st
                u = x / 32.0 - 1 : w = y / 32.0 - 1 : d = 1 - Sqr(u * u + w * w)
                f = Noise2(x * 0.075, y * 0.075, 20 + k) * 0.55 + Noise2(x * 0.17, y * 0.17, 30 + k) * 0.3 + Noise2(x * 0.4, y * 0.4, 40 + k) * 0.15
                cov(x, y) = Smooth(0.05, 0.75, d * 1.35 + (f - 0.5) * 0.9) * Smooth(0.0, 0.16, d) : sha(x, y) = Clamp(0.42 + f * 0.75, 0, 1)
            Next
        Next
        Cell im, (k Mod 2) * n, k \ 2 * n, n, -1
    Next
    texSmoke = CreateTexture(im) : FreeImage im : n = If(tiny, 8, 256) : im = CreateImage(n * 8, n * 2)
    ' Upper row: discs. Lower row: the same fall-off as a level band, for the length of a beam.
    For k = 0 To 15
        For y = 0 To 65 Step st
            For x = 0 To 65 Step st : u = If(k < 8, x / 32.0 - 1, 0.0) : w = y / 32.0 - 1 : d = Max(0.0, 1 - Sqr(u * u + w * w)) : cov(x, y) = d * d * (1.15 - d * 0.15) : Next
        Next
        Cell im, (k And 7) * n, (k \ 8) * n, n, GlowRGB(k And 7)
    Next
    texHalo = CreateTexture(im) : FreeImage im
End Sub

' One soft smoke puff: a camera-facing quad with a raised middle, so the sun shades it; lighter on top.
Public Sub FmPuff(m As Integer, px As Double, py As Double, pz As Double, col As Integer, r As Double, shape As Integer, turn As Double)
    Dim k, o, hi, lo As Integer
    Dim c, s, u, w, a, b, u0, v0 As Double
    c = CosR(turn) * r : s = SinR(turn) * r : u0 = (shape And 1) * 0.5 : v0 = If(shape > 1, 0.0, 0.5)
    hi = MixRGB(col, RGB(255, 240, 220), 0.22) : lo = MixRGB(col, RGB(8, 8, 14), 0.3)
    ' The middle comes forward, but never past the camera: that would cut the puff along a straight line.
    a = Max(0.0, Min(r * 0.7, ((px - camX) * fX + (py - camY) * fY + (pz - camZ) * fZ) * 0.5 - 0.3)) : o = AddVertex(m, px - fX * a, py - fY * a, pz - fZ * a, u0 + 0.25, v0 + 0.25) : VertexColor m, o, col
    For k = 0 To 3
        a = If(k = 0 Or k = 3, -1.0, 1.0) : b = If(k < 2, -1.0, 1.0) : u = a * c - b * s : w = a * s + b * c
        AddVertex m, px + rX * u + uX * w, py + rY * u + uY * w, pz + rZ * u + uZ * w, u0 + 0.25 + a * 0.248, v0 + 0.25 + b * 0.248 : VertexColor m, o + 1 + k, If(w > 0, hi, lo)
    Next
    For k = 0 To 3 : AddTriangle m, o, o + 1 + k, o + 1 + (k + 1) Mod 4 : Next
    nTri += 4
End Sub

' Two border points of a halo and, unless a new cell starts, the quad to the two before them.
Sub HaloEdge(m As Integer, x As Double, y As Double, z As Double, ux As Double, uy As Double, uz As Double, u As Double, v0 As Double)
    Dim o As Integer
    o = AddVertex(m, x + ux, y + uy, z + uz, u, v0 + 0.49) : AddVertex m, x - ux, y - uy, z - uz, u, v0
    If joinN = m AndAlso v0 = joinV Then Quad m, o - 2, o, o + 1, o - 1
    joinN = m : joinV = v0
End Sub

' A soft glow of colour c from 1 to 2, w wide with round ends; both ends equal give a disc.
Public Sub FmHalo(m As Integer, x1 As Double, y1 As Double, z1 As Double, x2 As Double, y2 As Double, z2 As Double, w As Double, c As Integer)
    Dim ax, ay, az, tx, ty, tz, ux, uy, uz, l, k, px, py, pz As Double
    Dim i, n As Integer
    ax = x2 - x1 : ay = y2 - y1 : az = z2 - z1 : l = Sqr(ax * ax + ay * ay + az * az) : joinN = 0
    If l < 0.01 Then ax = rX : ay = rY : az = rZ Else ax /= l : ay /= l : az /= l
    k = Clamp((camX - x1) * ax + (camY - y1) * ay + (camZ - z1) * az, 0, l) : tx = camX - x1 - ax * k : ty = camY - y1 - ay * k : tz = camZ - z1 - az * k
    ' A glow close to the camera stays small: a screen full of light hides the fight.
    w = Min(w, 0.28 * Sqr(tx * tx + ty * ty + tz * tz)) : ux = ay * tz - az * ty : uy = az * tx - ax * tz : uz = ax * ty - ay * tx : k = Sqr(ux * ux + uy * uy + uz * uz)
    If k < 0.00001 Then Exit Sub
    k = w * 0.5 / k : ux *= k : uy *= k : uz *= k
    n = CInt(Clamp(l / (w * 3), 1, 6))
    For i = -1 To n + 2
        k = If(i < 1, If(i < 0, -w * 0.5, 0.0), If(i > n, l + If(i > n + 1, w * 0.5, 0.0), l * i / n)) : px = x1 + ax * k : py = y1 + ay * k : pz = z1 + az * k
        ' The caps take the halves of the disc; the band in between runs to and fro through its own cell.
        If i < 1 Or i > n Then HaloEdge m, px, py, pz, ux, uy, uz, (c + If(i < 0, 0.01, If(i > n + 1, 0.99, 0.5))) / 8, 0.505 Else HaloEdge m, px, py, pz, ux, uy, uz, (c + If(i And 1, 0.95, 0.05)) / 8, 0.005
        If i = 0 Then HaloEdge m, px, py, pz, ux, uy, uz, (c + 0.05) / 8, 0.005
    Next
    nTri += 4 + n * 2
End Sub

' A glow vertex of palette colour c.
Function V(m As Integer, x As Double, y As Double, z As Double, c As Integer) As Integer
    Return AddVertex(m, x, y, z, GlowU(c), 0.5)
End Function

' A camera-facing pointed strip from 1 to 2, w wide.
Public Sub FmStrip(m As Integer, x1 As Double, y1 As Double, z1 As Double, x2 As Double, y2 As Double, z2 As Double, w As Double, c As Integer)
    Dim ax, ay, az, tx, ty, tz, ux, uy, uz, l, k As Double
    Dim a, b, d, e, f, g As Integer
    ax = x2 - x1 : ay = y2 - y1 : az = z2 - z1
    ' It faces the camera at the point of the strip nearest to it, so long beams keep their width where it matters.
    k = Clamp(((camX - x1) * ax + (camY - y1) * ay + (camZ - z1) * az) / (ax * ax + ay * ay + az * az + 0.0001), 0.05, 0.95) : tx = camX - x1 - ax * k : ty = camY - y1 - ay * k : tz = camZ - z1 - az * k
    ux = ay * tz - az * ty : uy = az * tx - ax * tz : uz = ax * ty - ay * tx : l = Sqr(ux * ux + uy * uy + uz * uz)
    If l < 0.00001 Then Exit Sub
    l = w * 0.5 / l : ux *= l : uy *= l : uz *= l : k = Min(0.2, w * 1.5 / Sqr(ax * ax + ay * ay + az * az + 0.0001)) : a = V(m, x1, y1, z1, c) : b = V(m, x1 + ax * k + ux, y1 + ay * k + uy, z1 + az * k + uz, c)
    d = V(m, x1 + ax * k - ux, y1 + ay * k - uy, z1 + az * k - uz, c) : e = V(m, x2 - ax * k + ux, y2 - ay * k + uy, z2 - az * k + uz, c) : f = V(m, x2 - ax * k - ux, y2 - ay * k - uy, z2 - az * k - uz, c)
    g = V(m, x2, y2, z2, c) : AddTriangle m, a, b, d : Quad m, b, e, f, d : AddTriangle m, e, g, f
End Sub

' A camera-facing disc of ten corners.
Public Sub FmDisc(m As Integer, x As Double, y As Double, z As Double, r As Double, c As Integer)
    Dim i, o As Integer
    Dim a, b As Double
    o = V(m, x, y, z, c)
    For i = 0 To 9 : a = CosR(i * PI / 5) * r : b = SinR(i * PI / 5) * r : V m, x + rX * a + uX * b, y + rY * a + uY * b, z + rZ * a + uZ * b, c : Next
    For i = 0 To 9 : AddTriangle m, o, o + 1 + i, o + 1 + (i + 1) Mod 10 : Next
End Sub

' One continuous band of a shock ring, lying on the ground.
Public Sub FmBand(m As Integer, gx As Double, gy As Double, gz As Double, col As Integer, n As Integer, r As Double, w As Double)
    Dim k, o As Integer
    Dim c, s, x, z As Double
    o = -1
    For k = 0 To n
        c = CosR(k * 6.28318 / n) : s = SinR(k * 6.28318 / n) : x = gx + c * (r - w) : z = gz + s * (r - w) : o = V(m, x, Max(gy, HeightAt(x, z) + 0.4), z, col) : x = gx + c * (r + w) : z = gz + s * (r + w)
        V m, x, Max(gy, HeightAt(x, z) + 0.4), z, col
        If k > 0 Then Quad m, o - 2, o, o + 1, o - 1
    Next
End Sub
