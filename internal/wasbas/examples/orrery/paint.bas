' paint.bas - the noise and palettes behind the textures, painted once at start-up from the demo's own
' LCG (Rand). Every pixel is integer arithmetic on lattice noise (no Sin, no Cos), so a run paints the
' same pixels everywhere: a 256 x 128 field of value noise feeds the planets, the table and the window.
Dim prng As Integer = 4417

' Rand is the painters' LCG: 0 .. span - 1.
Public Function Rand(span As Integer) As Integer
    prng = prng * 1103515245 + 12345
    Return ((prng \ 65536) And 32767) Mod span
End Function

Dim fld(32767) As Integer
Dim hf(8191) As Integer
Dim lat(960) As Integer
Dim sm(255) As Integer
Public Dim rt(1023) As Integer
Public Dim pr(255) As Integer
Public Dim pg(255) As Integer
Public Dim pb(255) As Integer
Dim jEnd() As Integer = {14, 34, 52, 68, 84, 108, 124, 146, 166, 186, 204, 226, 244, 255}
Dim jCol() As Integer = {RGB(170, 140, 110), RGB(214, 190, 150), RGB(176, 120, 78), RGB(228, 208, 170), RGB(150, 98, 64), RGB(232, 214, 178), RGB(190, 128, 84), RGB(236, 220, 186), RGB(160, 104, 68), RGB(222, 196, 154), RGB(178, 118, 76), RGB(226, 206, 166), RGB(170, 128, 96), RGB(140, 112, 92)}
Dim sEnd() As Integer = {20, 44, 62, 88, 110, 140, 164, 190, 214, 236, 255}
Dim sCol() As Integer = {RGB(190, 160, 112), RGB(224, 204, 154), RGB(204, 176, 124), RGB(238, 220, 172), RGB(196, 166, 114), RGB(226, 206, 158), RGB(208, 180, 128), RGB(236, 216, 168), RGB(198, 168, 116), RGB(222, 200, 150), RGB(186, 156, 108)}
Dim ready As Boolean

' Oct is one octave of 2-D value noise at the lattice from base, cell pixels apart (cells wrap in x).
Function Oct(base As Integer, cell As Integer, x As Integer, y As Integer) As Integer
    Dim gw As Integer = 256 \ cell + 1
    Dim s As Integer = 256 \ cell
    Dim fx As Integer = sm((x Mod cell) * s)
    Dim fy As Integer = sm((y Mod cell) * s)
    Dim p As Integer = base + (y \ cell) * gw + x \ cell
    Dim a As Integer = lat(p) + ((lat(p + 1) - lat(p)) * fx) \ 256
    Dim b As Integer = lat(p + gw) + ((lat(p + gw + 1) - lat(p + gw)) * fx) \ 256
    Return a + ((b - a) * fy) \ 256
End Function

' G1 is 1-D value noise at the lattice from base, cell pixels apart (x 0 .. 255).
Public Function G1(base As Integer, cell As Integer, x As Integer) As Integer
    Dim p As Integer = base + x \ cell
    Dim fx As Integer = sm((x Mod cell) * (256 \ cell))
    Return lat(p) + ((lat(p + 1) - lat(p)) * fx) \ 256
End Function

' Fl reads the field with both coordinates wrapped.
Public Function Fl(x As Integer, y As Integer) As Integer
    Return fld((y And 127) * 256 + (x And 255))
End Function

' Lattice fills the random lattice of one 2-D octave (cell 32, 16 or 8 pixels apart).
Sub Lattice(base As Integer, cell As Integer)
    Dim gw As Integer = 256 \ cell + 1
    Dim gh As Integer = 128 \ cell + 1
    Dim i, j As Integer
    For j = 0 To gh - 1
        For i = 0 To gw - 2
            lat(base + j * gw + i) = Rand(256)
        Next
        lat(base + j * gw + gw - 1) = lat(base + j * gw)
    Next
End Sub

Sub Lattice1(base As Integer, cell As Integer)
    Dim i As Integer
    For i = 0 To 256 \ cell - 1
        lat(base + i) = Rand(256)
    Next
    lat(base + 256 \ cell) = lat(base)
End Sub

' Prepare builds the tables once: the smoothstep table, the lattices, a table of random bytes (rt, for
' grain) and the field. The field is three octaves stretched about the middle (0 .. 255), computed on
' every second pixel and blended in between.
Public Sub Prepare()
    Dim i, x, y, xo, yo, a, b, c, d As Integer
    If ready Then Exit Sub
    ready = True
    For i = 0 To 255
        sm(i) = i * i * (768 - 2 * i) \ 65536
    Next
    Lattice 0, 32
    Lattice 45, 16
    Lattice 198, 8
    Lattice1 759, 32
    Lattice1 780, 8
    Lattice1 820, 2
    For i = 0 To 1023
        rt(i) = Rand(256)
    Next
    For y = 0 To 63
        For x = 0 To 127
            i = (Oct(0, 32, x * 2, y * 2) * 8 + Oct(45, 16, x * 2, y * 2) * 5 + Oct(198, 8, x * 2, y * 2) * 3) \ 16
            hf(y * 128 + x) = Max(0, Min(255, (i - 128) * 3 \ 2 + 128))
        Next
    Next
    For y = 0 To 127
        yo = y And 1
        For x = 0 To 255
            xo = x And 1
            i = (y \ 2) * 128
            a = hf(i + x \ 2)
            b = hf(i + ((x \ 2 + 1) And 127))
            i = Min(63, y \ 2 + 1) * 128
            c = hf(i + x \ 2)
            d = hf(i + ((x \ 2 + 1) And 127))
            fld(y * 256 + x) = (a * (2 - xo) * (2 - yo) + b * xo * (2 - yo) + c * (2 - xo) * yo + d * xo * yo) \ 4
        Next
    Next
End Sub

' Ramp fills palette entries i0 .. i1 with a straight blend of two colours.
Public Sub Ramp(i0 As Integer, i1 As Integer, r0 As Integer, g0 As Integer, b0 As Integer, r1 As Integer, g1 As Integer, b1 As Integer)
    Dim i As Integer
    Dim n As Integer = Max(1, i1 - i0)
    For i = i0 To i1
        pr(i) = r0 + (r1 - r0) * (i - i0) \ n
        pg(i) = g0 + (g1 - g0) * (i - i0) \ n
        pb(i) = b0 + (b1 - b0) * (i - i0) \ n
    Next
End Sub

' Bands fills the palette with flat bands (band k ends at ends(k)), then blurs the edges soft.
Sub Bands(ends() As Integer, cols() As Integer, n As Integer)
    Dim i, k, pass As Integer
    k = 0
    For i = 0 To 255
        If i > ends(k) AndAlso k < n - 1 Then k += 1
        pr(i) = (cols(k) \ 65536) And 255
        pg(i) = (cols(k) \ 256) And 255
        pb(i) = cols(k) And 255
    Next
    For pass = 1 To 3
        For i = 1 To 254
            pr(i) = (pr(i - 1) + 2 * pr(i) + pr(i + 1)) \ 4
            pg(i) = (pg(i - 1) + 2 * pg(i) + pg(i + 1)) \ 4
            pb(i) = (pb(i - 1) + 2 * pb(i) + pb(i + 1)) \ 4
        Next
    Next
End Sub

' Earth (256 x 128): deep to shallow ocean, green lowlands that turn brown and then dark on the
' highlands, ragged white caps and thin cloud streaks.
Public Function Earth() As Integer
    Dim img As Integer = CreateImage(256, 128)
    Dim x, y, n, c, r, g, b, a, cy As Integer
    Dim cx(255) As Integer
    For x = 0 To 255
        cx(x) = (x \ 3 + 90) And 255
    Next
    Ramp 0, 143, 14, 46, 112, 30, 78, 150
    Ramp 144, 148, 70, 150, 170, 190, 180, 120
    Ramp 149, 190, 46, 104, 48, 92, 122, 52
    Ramp 191, 225, 92, 122, 52, 126, 96, 60
    Ramp 226, 255, 126, 96, 60, 84, 70, 60
    For y = 0 To 127
        cy = ((y * 3 + 40) And 127) * 256
        For x = 0 To 255
            n = fld(y * 256 + x)
            r = pr(n)
            g = pg(n)
            b = pb(n)
            c = fld(cy + cx(x))
            If c > 168 Then
                a = Min(190, (c - 168) * 5)
                r += (240 - r) * a \ 256
                g += (242 - g) * a \ 256
                b += (246 - b) * a \ 256
            End If
            If (y < 20 OrElse y > 107) AndAlso (y + n \ 24 < 9 OrElse 127 - y + n \ 24 < 9) Then
                r = 236
                g = 240
                b = 246
            End If
            SetPixel img, x, y, RGB(r, g, b)
        Next
    Next
    Return CreateTexture(img)
End Function

' Jupiter (256 x 128): cream, tan and rust bands whose edges are pushed about by the noise, and the
' Great Red Spot.
Public Function Jupiter() As Integer
    Dim img As Integer = CreateImage(256, 128)
    Dim x, y, n, m, yy, j, e, f, t, r, g, b, sr, dy As Integer
    Dim dx(255) As Integer
    For x = 0 To 255
        dx(x) = (x - 176) * (x - 176) * 144
    Next
    Bands jEnd, jCol, 14
    For y = 0 To 127
        dy = (y - 84) * (y - 84) * 676
        For x = 0 To 255
            n = fld(y * 256 + (x \ 2))
            m = rt((x * 5 + y * 29) And 1023)
            yy = Max(0, Min(255, y * 2 + (n - 128) \ 4 + (m - 128) \ 20))
            j = (m - 128) \ 14
            r = pr(yy) + j
            g = pg(yy) + j
            b = pb(yy) + j
            e = dx(x) + dy
            If e <= 97344 Then
                f = e * 255 \ 97344
                sr = (m - 128) \ 8
                t = 256
                If f > 200 Then t = (255 - f) * 256 \ 55
                r += (160 + 54 * f \ 255 + sr - r) * t \ 256
                g += (54 + 78 * f \ 255 + sr - g) * t \ 256
                b += (30 + 62 * f \ 255 + sr - b) * t \ 256
            End If
            SetPixel img, x, y, RGB(r, g, b)
        Next
    Next
    Return CreateTexture(img)
End Function

' Saturn (128 x 64): pale gold bands with only a little turbulence.
Public Function Saturn() As Integer
    Dim img As Integer = CreateImage(128, 64)
    Dim x, y, yy, j As Integer
    Bands sEnd, sCol, 11
    For y = 0 To 63
        For x = 0 To 127
            yy = Max(0, Min(255, y * 4 + (fld(y * 512 + x * 2) - 128) \ 12))
            j = (rt((x * 5 + y * 29) And 1023) - 128) \ 18
            SetPixel img, x, y, RGB(pr(yy) + j, pg(yy) + j, pb(yy) + j)
        Next
    Next
    Return CreateTexture(img)
End Function
