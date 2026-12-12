' night.bas - a winter sky behind a real opening in the north wall. The wall and
' the wooden bars occlude the snow and the meteor from every camera angle.
Import room
Import paint

Dim snowFar, snowNear, meteor As Integer

' Moonlight over two ridges and a village. The sky is wider than the window so
' that looking through the panes from the side reveals more of the landscape.
Function NightSky() As Integer
    Dim img As Integer = CreateImage(256, 224)
    Dim x, y, d, k, v, halo, tone, ridge, roof, ink, house As Integer
    For x = 0 To 255
        ridge = 132 + G1(759, 32, x) \ 9 + G1(780, 8, x) \ 22
        house = x \ 18
        roof = 154 + rt(house + 360) \ 16 + Abs((x Mod 18) - 9)
        For y = 0 To 223
            d = (x - 81) * (x - 81) + (y - 91) * (y - 91)
            halo = 30000 \ (d + 250)
            v = y * y \ 300
            ink = RGB(6 + v \ 2 + halo, 14 + v + halo, 39 + v + halo)
            If d <= 196 Then
                tone = 215 + Fl(x * 3, y * 3) \ 7
                ink = RGB(tone, tone + 3, 255)
            ElseIf y >= roof Then
                ink = RGB(9, 15, 33)
                If y = roof Then ink = RGB(118, 144, 178)
                If y > roof + 6 AndAlso (x Mod 6) < 2 AndAlso (y Mod 9) < 3 AndAlso rt(x \ 6 + (y \ 9) * 32) > 160 Then ink = RGB(255, 179, 84)
            ElseIf y >= ridge Then
                ink = RGB(26, 48, 77)
            ElseIf y > 115 + G1(780, 8, x) \ 13 Then
                ink = RGB(52, 78, 118)
            End If
            SetPixel img, x, y, ink
        Next
    Next
    For k = 1 To 40
        x = Rand(256)
        y = Rand(110)
        v = 165 + Rand(90)
        SetPixel img, x, y, RGB(v, v, 255)
    Next
    Return CreateTexture(img)
End Function

' Two identical strips per layer let the fall wrap without a jump. Only the
' cloud transforms move each frame, never individual flakes or texture pixels.
Function SnowLayer(size As Double, count As Integer, seed As Integer) As Integer
    Dim cloud As Integer = CreatePoints(size)
    Dim i, j, c As Integer
    Dim x, y, z As Double
    For i = 0 To count - 1
        j = seed + i * 4
        x = (rt(j) - 128) / 80
        y = rt(j + 1) / 100
        z = rt(j + 2) / 4000
        c = RGB(128 + rt(j + 3) \ 3, 162 + rt(j + 3) \ 3, 255)
        AddPoint cloud, x, y, z, c
        AddPoint cloud, x, y + 2.56, z, c
    Next
    Return cloud
End Function

Sub BuildMeteor()
    Dim e, i As Integer
    meteor = CreatePivot()
    For i = 0 To 6
        e = Box(i * 0.045, 0, 0, 0.046, 0.011 - 0.0014 * i, 0.005, 0, 1)
        EntityEmissive e, RGB(174, 218, 255), 3.2 / (1 + i * i)
        EntityParent e, meteor, False
    Next
    e = CreateSphere(8)
    ScaleEntity e, 0.028, 0.028, 0.028
    EntityEmissive e, RGB(230, 243, 255), 5
    EntityParent e, meteor, False
    RotateEntity meteor, 0, 0, 20
    EntityShadow meteor, False, False
End Sub

Public Sub BuildWindow()
    Dim e, i As Integer
    Dim x As Double
    ' Clear opening x = -0.6 .. 1.4 and y = 0 .. 2.
    e = Box(-1.95, 1.07, -3.25, 2.7, 3.66, 0.1, plaster, 0.8)
    e = Box(2.35, 1.07, -3.25, 1.9, 3.66, 0.1, plaster, 0.8)
    e = Box(0.4, 2.45, -3.25, 2, 0.9, 0.1, plaster, 0.8)
    e = Box(0.4, -0.38, -3.25, 2, 0.76, 0.1, plaster, 0.8)
    e = Box(0.4, 1, -3.62, 2.96, 2.6, 0.02, 0, 1)
    EntityTexture e, NightSky(), "emissive"
    EntityEmissive e, RGB(255, 255, 255), 1.35
    EntityShadow e, False, False
    For i = -1 To 1 Step 2
        x = 0.4 + i * 1.04
        e = Box(x, 1, -3.16, 0.11, 2.12, 0.18, walnut, 0.5)
        e = Box(x, 1, -3.06, 0.018, 2.12, 0.025, brass, 0.4)
        e = Box(0.4, 1 + i * 1.03, -3.12, 2.32, 0.1, 0.32, walnut, 0.4)
    Next
    e = Box(0.4, 1, -3.19, 0.045, 2, 0.08, darkWood, 0.5)
    e = Box(0.4, 0.8, -3.19, 2, 0.045, 0.08, darkWood, 0.5)
    e = Box(0.4, 1.72, -3.19, 2, 0.04, 0.08, darkWood, 0.5)
    snowFar = SnowLayer(2.4, 138, 0)
    snowNear = SnowLayer(4, 67, 560)
    BuildMeteor
End Sub

Public Sub UpdateNight(t As Double)
    Dim a As Double = t * 0.18
    Dim b As Double = t * 0.33
    Dim phase As Double = t - 7 * Int(t / 7)
    PositionEntity snowFar, 0.4 + 0.13 * Sin(t * 0.8), -0.22 - (a - 2.56 * Int(a / 2.56)), -3.45
    PositionEntity snowNear, 0.4 + 0.24 * Sin(t * 1.12), -0.22 - (b - 2.56 * Int(b / 2.56)), -3.32
    If phase >= 0.9 AndAlso phase < 2.6 Then
        ShowEntity meteor
        PositionEntity meteor, 1.85 - 1.9 * (phase - 0.9), 1.82 - 0.69 * (phase - 0.9), -3.53
    Else
        HideEntity meteor
    End If
End Sub
