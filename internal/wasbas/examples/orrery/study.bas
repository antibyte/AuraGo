' study.bas - the astronomer's equipment and wall decorations. Build once
' from WasBas primitives and a small star chart shared by the framed prints.
Import room
Import paint

Dim pendulum, minuteHand, hourHand As Integer

' A circular star atlas with a graticule, the ecliptic and two constellations.
Function StarChart() As Integer
    Dim img As Integer = CreateImage(144, 144)
    Dim sx() As Integer = {28, 38, 51, 65, 78, 93, 82, 65, 68, 79, 91, 101, 114}
    Dim sy() As Integer = {61, 48, 47, 53, 38, 52, 65, 53, 99, 84, 101, 82, 92}
    Dim x, y, d, k, i, v, ink, gold As Integer
    gold = RGB(230, 182, 104)
    For y = -71 To 72
        For x = -71 To 72
            d = x * x + y * y
            ink = RGB(19, 38, 62)
            If d < 3800 Then
                If Abs(d - 400) < 14 OrElse Abs(d - 1600) < 30 OrElse Abs(y) = Abs(x) OrElse x = 0 OrElse y = 0 Then ink = RGB(63, 94, 114)
                If Abs(4 * y + x + 24) < 2 Then ink = RGB(158, 118, 63)
            ElseIf d < 3950 OrElse Abs(d - 4300) < 60 OrElse Abs(x) = 68 OrElse Abs(y) = 68 Then
                ink = gold
            End If
            SetPixel img, x + 71, y + 71, ink
        Next
    Next
    For k = 0 To 210
        x = rt(k * 2) \ 2 - 64
        y = rt(k * 2 + 1) \ 2 - 64
        If x * x + y * y < 3600 Then SetPixel img, x + 71, y + 71, RGB(174, 193, 212)
    Next
    For k = 0 To 12
        If k <> 0 AndAlso k <> 8 Then
            For i = 0 To 24
                x = (sx(k - 1) * (24 - i) + sx(k) * i) \ 24
                y = (sy(k - 1) * (24 - i) + sy(k) * i) \ 24
                SetPixel img, x, y, gold
            Next
        End If
        For v = -2 To 2
            SetPixel img, sx(k) + v, sy(k), RGB(255, 242, 188)
            SetPixel img, sx(k), sy(k) + v, RGB(255, 242, 188)
        Next
    Next
    Return CreateTexture(img)
End Function

Sub FramedChart(tex As Integer, x As Double, z As Double, angle As Double)
    Dim p As Integer = CreatePivot()
    Dim e As Integer
    e = Box(0, 0, 0, 1.48, 1.48, 0.06, walnut, 0.45)
    EntityParent e, p, False
    e = Box(0, 0, 0.035, 1.41, 1.41, 0.018, brass, 0.35)
    EntityParent e, p, False
    e = Box(0, 0, 0.05, 1.37, 1.37, 0.018, 0, 0.9)
    EntityTexture e, tex, "emissive"
    EntityEmissive e, RGB(255, 245, 220), 0.46
    EntityParent e, p, False
    RotateEntity p, 0, angle, 0
    PositionEntity p, x, 1.08, z
End Sub

' Cylinders along the local Y axis of a pivot, used for lens cells and the barrel.
Sub Tube(p As Integer, y As Double, diameter As Double, length As Double, c As Integer)
    Dim e As Integer = CreateCylinder(24)
    ScaleEntity e, diameter, length, diameter
    PositionEntity e, 0, y, 0
    EntityColor e, c
    EntityPBR e, 0.55, 0.35
    If c = brass Then EntityEmissive e, brass, 0.17
    EntityParent e, p, False
End Sub

Sub Telescope()
    Dim barrel As Integer = CreatePivot()
    Dim stand As Integer = CreatePivot()
    Dim e, i As Integer
    For i = 0 To 2
        e = Box(0, 0, 0, 0.052, 1.52, 0.055, walnut, 0.55)
        RotateEntity e, 0, i * 120 + 20, 15
        MoveEntity e, 0, -0.76, 0
        EntityParent e, stand, False
    Next
    Tube stand, -0.04, 0.17, 0.09, brass
    Tube stand, 0.065, 0.06, 0.15, brass
    Tube barrel, 0.08, 0.136, 0.9, RGB(156, 96, 44)
    Tube barrel, -0.45, 0.086, 0.19, brass
    Tube barrel, -0.56, 0.055, 0.06, darkWood
    Tube barrel, 0.52, 0.17, 0.09, brass
    Tube barrel, 0.57, 0.135, 0.012, RGB(26, 81, 110)
    For i = -1 To 1
        Tube barrel, 0.035 + 0.36 * i, 0.154, 0.036, brass
    Next
    RotateEntity barrel, 0, 26, -66
    PositionEntity barrel, 0, 0.15, 0
    EntityParent barrel, stand, False
    PositionEntity stand, -2.04, 0.71, -1.35
End Sub

' The clock faces into the room from the south wall. Each hand pivots at the hub.
Function Hand(length As Double, width As Double, z As Double) As Integer
    Dim p As Integer = CreatePivot()
    Dim e As Integer = Box(0, length * 0.4, 0, width, length, 0.01, darkWood, 0.5)
    EntityParent e, p, False
    PositionEntity p, -0.84, 1.36, z
    Return p
End Function

Sub WallClock()
    Dim dial As Integer = CreatePivot()
    Dim e, i As Integer
    e = Box(-0.84, 0.98, 3.13, 0.68, 1.62, 0.13, walnut, 0.45)
    e = Box(-0.84, 0.58, 3.06, 0.54, 0.74, 0.02, darkWood, 0.55)
    e = Box(-0.84, 0.18, 3.08, 0.86, 0.08, 0.22, walnut, 0.4)
    pendulum = CreatePivot()
    Tube pendulum, -0.42, 0.024, 0.84, brass
    e = CreateSphere(16)
    ScaleEntity e, 0.24, 0.24, 0.058
    PositionEntity e, 0, -0.84, 0
    EntityColor e, brass
    EntityEmissive e, brass, 0.35
    EntityParent e, pendulum, False
    PositionEntity pendulum, -0.84, 1.24, 3.01
    Tube dial, 0, 0.99, 0.14, walnut
    Tube dial, 0.07, 0.9, 0.03, brass
    Tube dial, 0.085, 0.84, 0.02, RGB(248, 217, 168)
    Tube dial, 0.12, 0.055, 0.06, brass
    RotateEntity dial, -90, 0, 0
    PositionEntity dial, -0.84, 1.36, 2.92
    For i = 0 To 11
        e = Box(-0.84, 1.36, 2.82, 0.024, 0.075, 0.008, darkWood, 0.5)
        RotateEntity e, 0, 0, 30 * i
        MoveEntity e, 0, 0.35, 0
    Next
    hourHand = Hand(0.26, 0.036, 2.81)
    minuteHand = Hand(0.37, 0.02, 2.79)
End Sub

Public Sub UpdateClockFace(t As Double)
    RotateEntity pendulum, 0, 0, 8 * Sin(t * 3.14159265)
    RotateEntity minuteHand, 0, 0, 60 + t / 10
    RotateEntity hourHand, 0, 0, -55 + t / 120
End Sub

' Two bound atlases with cream page edges on the unused outer rim of the table.
Sub Atlas(x As Double, y As Double, z As Double, angle As Double, c As Integer)
    Dim p As Integer = CreatePivot()
    Dim e, i As Integer
    e = Box(0, 0.025, 0, 0.29, 0.041, 0.21, RGB(226, 187, 131), 0.8)
    EntityParent e, p, False
    For i = 0 To 1
        e = Box(0, 0.003 + i * 0.044, 0, 0.3, 0.006, 0.22, c, 0.55)
        EntityParent e, p, False
    Next
    e = Box(0, 0.025, 0.107, 0.3, 0.05, 0.012, c, 0.5)
    EntityParent e, p, False
    For i = -1 To 1 Step 2
        e = Box(i * 0.118, 0.025, 0.114, 0.007, 0.049, 0.003, brass, 0.5)
        EntityParent e, p, False
    Next
    RotateEntity p, 0, angle, 0
    PositionEntity p, x, y, z
End Sub

Public Sub Furnish()
    Dim chart As Integer = StarChart()
    Dim e As Integer
    FramedChart chart, -2.06, -3.155, 0
    FramedChart chart, 3.155, 0.72, -90
    Telescope
    WallClock
    Atlas -0.18, 0, -0.84, 21, RGB(93, 27, 24)
    Atlas -0.17, 0.05, -0.83, 10, RGB(24, 66, 66)
    e = CreateTorus(0.055, 32)
    ScaleEntity e, 0.124, 0.124, 0.124
    RotateEntity e, 90, 0, 0
    PositionEntity e, -0.21, 0.105, -0.81
    EntityColor e, brass
    EntityPBR e, 0.8, 0.26
    e = CreateCylinder(32)
    ScaleEntity e, 0.115, 0.004, 0.115
    PositionEntity e, -0.21, 0.105, -0.81
    EntityColor e, RGB(128, 198, 236)
    EntityAlpha e, 0.3
    EntityPBR e, 0.1, 0.1
    EntityShadow e, False, False
    e = Box(-0.09, 0.107, -0.85, 0.14, 0.014, 0.018, walnut, 0.4)
    RotateEntity e, 0, 18, 0
End Sub
