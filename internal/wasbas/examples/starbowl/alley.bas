' The decorative lane markings and lights have no bodies.
Const ICE = &H72F7EA
Const HOT = &HFF694B
Const GOLD = &HFFCE72

Public Sub PinPart(root As Integer, h As Integer, y As Double, w As Double, height As Double, tint As Integer)
    EntityParent h, root, False
    PositionEntity h, 0, y, 0
    ScaleEntity h, w, height, w
    EntityColor h, tint
    EntityPBR h, 0.08, 0.23
    EntityShadow h, True, True
End Sub

Function Block(x As Double, y As Double, z As Double, w As Double, h As Double, d As Double, tint As Integer, Optional glow As Double = 0) As Integer
    Dim part As Integer = CreateCube()
    ScaleEntity part, w, h, d
    PositionEntity part, x, y, z
    EntityColor part, tint
    If glow > 0 Then EntityEmissive part, tint, glow
    Return part
End Function

Public Function BuildLane() As Integer
    WorldClearColor &H0A102A
    WorldBloom 0.31, 0.38, 0.89
    Dim view As Integer = CreateCamera(39)
    PositionEntity view, 0, 4.25, 10.1
    LookAt view, 0, 0.4, -0.1
    Dim lamp As Integer = CreateLight("hemisphere", &HDAEAFF, 1.55)
    LightColor lamp, &HDAEAFF, 1.55, &HF9A481
    lamp = CreateLight("directional", &HFFF1DB, 2.15)
    PositionEntity lamp, -4, 8, 3
    LookAt lamp, 0, 0, -2
    WorldShadows True
    LightShadow lamp, True, 1024, 13
    Dim deck As Integer = Block(0, -0.12, 0, 6.2, 0.24, 12, &HCA8151)
    Physics3D deck, 0
    EntityShadow deck, False, True
    For i As Integer = -7 To 7
        Dim board As Integer = Block(0.41*i, 0, 0, 0.404, 0.007, 12, RGB(215+8*(i Mod 3), 140+6*(i Mod 3), 78))
        EntityPBR board, 0.11, 0.33
        EntityShadow board, False, True
        For j As Integer = 0 To 2
            Block 0.41*i, 0.004, -4.6+3.3*j+0.65*((i+9) Mod 4), 0.4, 0.003, 0.012, &HA5593C
        Next
    Next
    For i As Integer = -3 To 3
        For side As Integer = -1 To 1 Step 2
            Dim arrow As Integer = Block(0.71*i+0.043*side, 0.007, 1.2+Abs(i)*0.3, 0.045, 0.005, 0.23, &H632D41)
            RotateEntity arrow, 0, 24*side, 0
        Next
    Next
    Block 0, 0.008, 4.22, 6.16, 0.005, 0.065, &H742B43
    For side As Integer = -1 To 1 Step 2
        Block side*3.34, -0.23, 0, 0.5, 0.28, 12, &H161931
        Block side*3.72, 0, 0, 0.34, 0.37, 12, &H233052
        Block side*3.72, 0.19, 0, 0.085, 0.026, 12, ICE, 1.25
        For n As Integer = 0 To 12
            Block side*3.12, 0, n*0.91-5.45, 0.05, 0.05, 0.58, GOLD, 0.65
        Next
        For n As Integer = 0 To 7
            Dim h As Double = 1.8+0.65*Sin(n*1.8)
            Block side*(4.4+n*0.81), h/2, -6.4, 0.73, h, 0.4, &H1C284E
            Block side*(4.4+n*0.81), h, -6.4, 0.73, 0.055, 0.4, HOT, 1.5
        Next
        For n As Integer = 0 To 3
            Dim rail As Integer = Block(side*(3.25+n*0.56), 2.15, -7, 0.14, 5, 0.16, ICE, 1.18)
            RotateEntity rail, 0, 0, -30*side
        Next
    Next
    Block 0, 2.5, -8, 36, 10, 0.4, &H191C43
    For n As Integer = 0 To 2
        Dim ring As Integer = CreateTorus(0.032, 64)
        Dim size As Double = 2.6+n*0.78
        ScaleEntity ring, size, size, size
        PositionEntity ring, 0, 1.72, -7.3
        EntityColor ring, HOT
        EntityEmissive ring, HOT, 1.5
    Next
    Return view
End Function

Public Sub Scoreboard(cam As Integer, aim As Double, t As Double, flight As Double, shots As Integer, down As Integer)
    If flight <= 0 AndAlso down < 10 Then
        For i As Integer = 0 To 7
            CameraProject cam, aim, 0.03, 1.15-i*0.33
            Circle ProjectedX(), ProjectedY(), 2.8+Sin(i*0.6+t*5), &HFFFADF
        Next
    End If
    Rect 0, 0, 960, 57, &H0A122C
    Rect 0, 512, 960, 64, &H0A122C
    TextSize 24
    DrawText 29, 15, "STARBOWL", ICE
    DrawText 370, 15, "PINS  " & down & "/10", GOLD
    DrawText 752, 15, "ROLLS  " & shots, &HFFF0CE
    TextSize 18
    If down = 10 Then
        DrawText 131, 536, "ALL TEN DOWN!    TAP OR PRESS SPACE FOR A NEW RACK", GOLD
    Else
        DrawText 43, 536, "TAP TO BOWL    /    LEFT + RIGHT TO AIM    /    SPACE TO ROLL", &HFDF2D9
        DrawText 788, 536, "R  RESET", ICE
    End If
End Sub
