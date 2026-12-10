' sprites: SPRITES sprites per frame for FRAMES frames with DrawSprite and Flip; prints a position checksum
Const SPRITES = 10000
Const FRAMES = 150
Const SW = 640
Const SH = 360

Screen SW, SH
Dim px(SPRITES - 1) As Integer
Dim py(SPRITES - 1) As Integer
Dim vx(SPRITES - 1) As Integer
Dim vy(SPRITES - 1) As Integer
Dim img As Integer = CreateImage(8, 8)
Dim i As Integer
Dim f As Integer
Dim x As Integer
Dim y As Integer
Dim total As Long = 0
For y = 0 To 7
    For x = 0 To 7
        If (x + y) Mod 3 <> 0 Then SetPixel img, x, y, RGB(255, 200, 80)
    Next
Next
For i = 0 To SPRITES - 1
    px(i) = (i * 37) Mod SW
    py(i) = (i * 91) Mod SH
    vx(i) = 1 + (i Mod 5)
    vy(i) = 1 + ((i \ 5) Mod 4)
    If i Mod 2 = 1 Then vx(i) = -vx(i)
Next
For f = 1 To FRAMES
    Cls RGB(4, 6, 18)
    For i = 0 To SPRITES - 1
        x = px(i) + vx(i)
        If x < 0 Or x >= SW Then
            vx(i) = -vx(i)
            x = px(i) + vx(i)
        End If
        y = py(i) + vy(i)
        If y < 0 Or y >= SH Then
            vy(i) = -vy(i)
            y = py(i) + vy(i)
        End If
        px(i) = x
        py(i) = y
        DrawSprite img, x, y
    Next
    Flip
Next
For i = 0 To SPRITES - 1
    total = total + px(i) * 3 + py(i) * 7
Next
Print total
