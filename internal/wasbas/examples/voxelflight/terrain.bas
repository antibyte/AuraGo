' terrain.bas - 256 x 256 wrapping heightmap from diamond-square midpoint displacement

Public Const MAPCELLS = 65536
Public Const WATERLEVEL = 66

' hgt holds the map (cells 0..65535) and, behind it, the mip levels (see mips.bas).
Public Dim hgt(87295) As Integer
Public Dim veg(4095) As Integer
Dim mp(65535) As Double
Dim terSeed As Integer = 20261205

' TerRand is a 32-bit LCG; the result lies in -1 .. 1.
Function TerRand() As Double
    terSeed = terSeed * 1103515245 + 12345
    Return ((terSeed And &H7FFFFFFF) \ 65536) / 16383.5 - 1
End Function

Function MpAt(x As Integer, y As Integer) As Double
    Return mp((x And 255) + (y And 255) * 256)
End Function

' Fractal fills mp: a coarse random lattice every 64 cells, then the diamond
' step (square centres) and the square step (edge midpoints) down to cells
' of size minS. Indices wrap, so the map tiles seamlessly. The index maths is
' written out in the loops (no helper calls) because this runs 65,000 times.
Sub Fractal(amp0 As Double, rough As Double, minS As Integer)
    Dim s, half, x, y, x1, y0, y1, ym, yu As Integer
    Dim amp, k, v0, vc As Double
    amp = amp0
    For y = 0 To 255 Step 64
        For x = 0 To 255 Step 64
            mp(x + y * 256) = TerRand() * amp0
        Next
    Next
    s = 64
    Do While s > minS
        half = s \ 2
        k = amp / 16383.5
        For y = 0 To 255 Step s
            y0 = y * 256
            y1 = ((y + s) And 255) * 256
            ym = (y + half) * 256
            For x = 0 To 255 Step s
                x1 = (x + s) And 255
                terSeed = terSeed * 1103515245 + 12345
                mp((x + half) + ym) = (mp(x + y0) + mp(x1 + y0) + mp(x + y1) + mp(x1 + y1)) * 0.25 + ((terSeed And &H7FFFFFFF) \ 65536) * k - amp
            Next
        Next
        For y = 0 To 255 Step s
            y0 = y * 256
            y1 = ((y + s) And 255) * 256
            ym = (y + half) * 256
            yu = ((y - half) And 255) * 256
            For x = 0 To 255 Step s
                x1 = (x + s) And 255
                terSeed = terSeed * 1103515245 + 12345
                v0 = mp(x + y0)
                vc = mp((x + half) + ym)
                mp((x + half) + y0) = (v0 + mp(x1 + y0) + mp((x + half) + yu) + vc) * 0.25 + ((terSeed And &H7FFFFFFF) \ 65536) * k - amp
                terSeed = terSeed * 1103515245 + 12345
                mp(x + ym) = (v0 + mp(x + y1) + mp(((x - half) And 255) + ym) + vc) * 0.25 + ((terSeed And &H7FFFFFFF) \ 65536) * k - amp
            Next
        Next
        amp = amp * rough
        s = half
    Loop
End Sub

' MapRange finds the span of the lattice points (every st cells) of mp.
Dim mapLo, mapHi As Double

Sub MapRange(st As Integer)
    Dim x, y As Integer
    Dim v As Double
    mapLo = mp(0)
    mapHi = mp(0)
    For y = 0 To 255 Step st
        For x = 0 To 255 Step st
            v = mp(x + y * 256)
            If v < mapLo Then mapLo = v
            If v > mapHi Then mapHi = v
        Next
    Next
End Sub

' BuildTerrain makes the height map (0 .. 255, water cells are flattened later).
' The diamond-square runs down to a lattice of 2 cells, the last level is a
' plain interpolation (it keeps the map smooth and the set-up cheap). A
' second, coarse 64 x 64 map decides where forests grow.
Public Sub BuildTerrain()
    Dim i, j, x, y, o, xn, yn As Integer
    Dim t, sc, a, b, c, d As Double
    Dim shape(1023) As Integer
    Fractal 120, 0.5, 2
    MapRange 2
    sc = 1023 / (mapHi - mapLo)
    For i = 0 To 1023
        t = i / 1023
        shape(i) = CInt(Int(255 * t * (0.5 + 0.5 * t * t)))
    Next
    For y = 0 To 254 Step 2
        yn = ((y + 2) And 255) * 256
        o = y * 256
        a = mp(o) - mapLo
        c = mp(yn) - mapLo
        For x = 0 To 254 Step 2
            xn = (x + 2) And 255
            b = mp(xn + o) - mapLo
            d = mp(xn + yn) - mapLo
            hgt(x + o) = shape(CInt(a * sc))
            hgt(x + 1 + o) = shape(CInt((a + b) * 0.5 * sc))
            hgt(x + o + 256) = shape(CInt((a + c) * 0.5 * sc))
            hgt(x + 1 + o + 256) = shape(CInt((a + b + c + d) * 0.25 * sc))
            a = b
            c = d
        Next
    Next
    Fractal 100, 0.66, 4
    MapRange 4
    sc = 255 / (mapHi - mapLo)
    j = 0
    For y = 0 To 1023 Step 16
        For x = 0 To 63
            veg(j) = CInt(Int((mp(x * 4 + y * 64) - mapLo) * sc))
            j += 1
        Next
    Next
End Sub

' GroundF is the terrain height below a world position, bilinear between the
' four nearest cells (water counts as flat). It is continuous, so a camera
' that follows it does not jump from cell to cell.
Public Function GroundF(x As Double, y As Double) As Double
    Dim ix, iy, jx, jy As Integer
    Dim fx, fy, top, bot As Double
    ix = CInt(Int(x))
    iy = CInt(Int(y))
    fx = x - ix
    fy = y - iy
    ix = ix And 255
    jx = (ix + 1) And 255
    iy = (iy And 255) * 256
    jy = (iy + 256) And 65535
    top = Max(hgt(ix + iy), WATERLEVEL) * (1 - fx) + Max(hgt(jx + iy), WATERLEVEL) * fx
    bot = Max(hgt(ix + jy), WATERLEVEL) * (1 - fx) + Max(hgt(jx + jy), WATERLEVEL) * fx
    Return top * (1 - fy) + bot * fy
End Function

' GroundAt is the same height rounded to whole units (for the readouts).
Public Function GroundAt(x As Double, y As Double) As Integer
    Return CInt(GroundF(x, y))
End Function
