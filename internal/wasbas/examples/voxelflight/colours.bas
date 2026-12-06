' colours.bas - bakes the colour map: height bands, forests, variation and slope light
Import terrain

Public Const SUNX = 0.7071
Public Const SUNY = 0.7071

' One packed colour per cell (the mip levels follow the map, see mips.bas): red * 65536 + green * 256 + blue, already lit.
Public Dim cmap(87295) As Integer

Dim stH(15) As Integer
Dim stR(15) As Integer
Dim stG(15) As Integer
Dim stB(15) As Integer
Dim colR, colG, colB As Integer
Dim colSeed As Integer = 4711

Sub SetStop(i As Integer, h As Integer, r As Integer, g As Integer, b As Integer)
    stH(i) = h
    stR(i) = r
    stG(i) = g
    stB(i) = b
End Sub

' Land stops 0..8 run by height, water stops 10..13 run by depth.
Sub InitStops()
    SetStop 0, WATERLEVEL + 1, 232, 212, 158
    SetStop 1, WATERLEVEL + 6, 218, 198, 142
    SetStop 2, WATERLEVEL + 14, 142, 168, 80
    SetStop 3, WATERLEVEL + 45, 92, 142, 58
    SetStop 4, 140, 124, 132, 72
    SetStop 5, 168, 140, 128, 112
    SetStop 6, 200, 176, 168, 160
    SetStop 7, 222, 236, 238, 246
    SetStop 8, 255, 255, 255, 255
    SetStop 10, 0, 92, 190, 196
    SetStop 11, 8, 38, 146, 178
    SetStop 12, 26, 18, 96, 152
    SetStop 13, 70, 8, 48, 108
End Sub

' StopColour blends the stops first..last at position v into colR/colG/colB.
Sub StopColour(first As Integer, last As Integer, v As Integer)
    Dim i As Integer = first
    Dim t As Integer
    Do While i < last - 1 And v >= stH(i + 1)
        i += 1
    Loop
    t = (v - stH(i)) * 256 \ (stH(i + 1) - stH(i))
    If t < 0 Then t = 0
    If t > 256 Then t = 256
    colR = stR(i) + (stR(i + 1) - stR(i)) * t \ 256
    colG = stG(i) + (stG(i + 1) - stG(i)) * t \ 256
    colB = stB(i) + (stB(i + 1) - stB(i)) * t \ 256
End Sub

Public Function Clamp255(v As Integer) As Integer
    If v < 0 Then Return 0
    If v > 255 Then Return 255
    Return v
End Function

' ForestMix pulls the land colour in colR/colG/colB toward forest green.
Sub ForestMix(m As Integer)
    colR = colR + (40 - colR) * m \ 256
    colG = colG + (96 - colG) * m \ 256
    colB = colB + (48 - colB) * m \ 256
End Sub

' (Only light levels 6 to 25 occur: the shade table runs 120 .. 400, so m \ 16 stays in that span.)
' BuildColours colours every cell and flattens the water in hgt. Band colours
' come from lookup tables built once: a colour per (height or height + 256 for
' forest, light level) pair, already multiplied and clamped, and one per
' water depth.
Public Sub BuildColours()
    Dim i, x, y, vb, h, d, diff, m, rn, k, q, r, g, b, f As Integer
    Dim lutPack(14335) As Integer
    Dim wPack(70) As Integer
    Dim shadeLut(511) As Integer
    InitStops
    For h = WATERLEVEL + 1 To 255
        k = 0
        If h > WATERLEVEL + 9 And h < 150 Then
            k = Min(256, (h - WATERLEVEL - 9) * 24) * Min(256, (150 - h) * 12) \ 256
        End If
        For f = 0 To 1
            If f = 1 And k = 0 Then
                For q = 6 To 25
                    lutPack(h * 28 + 7168 + q) = lutPack(h * 28 + q)
                Next
            Else
                StopColour 0, 8, h
                If f = 1 Then ForestMix k
                For q = 6 To 25
                    m = q * 16 + 8
                    r = Min(255, colR * m \ 256)
                    g = Min(255, colG * m \ 256)
                    b = Min(255, colB * m \ 256)
                    lutPack(h * 28 + f * 7168 + q) = r * 65536 + g * 256 + b
                Next
            End If
        Next
    Next
    For d = 0 To WATERLEVEL
        StopColour 10, 13, d
        wPack(d) = colR * 65536 + colG * 256 + colB
    Next
    For i = 0 To 510
        shadeLut(i) = Max(120, Min(400, 256 + (i - 255) * 12))
    Next
    i = 0
    For y = 0 To 255
        vb = (y \ 4) * 64
        For x = 0 To 255
            h = hgt(i)
            colSeed = colSeed * 1103515245 + 12345
            rn = (colSeed And &H7FFFFFFF) \ 65536
            If h <= WATERLEVEL Then
                cmap(i) = wPack(WATERLEVEL - h) + ((rn And 7) - 3) * 65793
                hgt(i) = WATERLEVEL
            Else
                k = h * 28
                If veg(x \ 4 + vb) + ((rn \ 32) And 63) > 178 Then k += 7168
                diff = hgt((i - 257) And 65535) - hgt((i + 257) And 65535)
                m = (232 + (rn And 31)) * shadeLut(diff + 255) \ 256
                cmap(i) = lutPack(k + m \ 16)
            End If
            i += 1
        Next
    Next
End Sub
