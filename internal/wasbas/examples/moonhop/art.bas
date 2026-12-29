' Pixel art for the moving ears, paws and face. Leave the margins transparent.
Public Function BunnySheet() As Integer
    Dim img As Integer = CreateImage(256, 72)
    For f As Integer = 0 To 3
        For y As Integer = 0 To 71
            For x As Integer = 0 To 63
                Dim u As Double = Abs(x-31.5)
                Dim ear As Double = u-12-(33-y)*(0.18+0.07*Abs(2-f))
                Dim col As Integer = -1
                If ear*ear + (y-21)*(y-21)*0.14 < 46 Then col = &HFFF6EB
                If ear*ear + (y-21)*(y-21)*0.2 < 16 Then col = &HFE998F
                If (u-12)*(u-12) + (y-64)*(y-64) < 52 Then col = &HF3BFB2
                If u*u + (y-46)*(y-46)*1.48 < 816 Then
                    col = &HFFF6EB
                    If y > 54 Then col = &HFFE0D4
                    If (u-16)*(u-16) + (y-50)*(y-50)*2 < 22 Then col = &HFF9A96
                    If (u-11)*(u-11) + (y-44)*(y-44) < 15 Then
                        col = &H30234B
                        If f = 3 AndAlso Abs(y-44) > 1 Then col = &HFFF6EB
                        If f <> 3 AndAlso u < 11 AndAlso y < 44 Then col = &HFFFFFF
                    End If
                    If u+Abs(y-49) < 3 OrElse (u < 5 AndAlso y = 53-Int(u/3)) Then col = &H7D3F5C
                    If y > 57 AndAlso y < 64 Then col = &HF65365
                End If
                If col >= 0 Then SetPixel img, x+64*f, y, col
            Next
        Next
    Next
    SetFrames img, 64, 72
    Return img
End Function

Public Function StarImage() As Integer
    Dim img As Integer = CreateImage(46, 46)
    For y As Integer = 0 To 45
        For x As Integer = 0 To 45
            Dim u As Double = Abs(x-22.5)
            Dim v As Double = y-22.5
            Dim d As Double = 2.2*u-v
            If (d < 22 AndAlso v < 9) OrElse (u < 21 AndAlso v > 0.12*u-9 AndAlso v < 9-u*0.78) OrElse (u < 10+0.22*v AndAlso v < 10+0.65*u AndAlso v > 7-u) Then
                Dim tint As Integer = &HFFCC47
                If y < 21 Then tint = &HFFF59C
                If y > 29 Then tint = &HFF962F
                If (u-5)*(u-5) + (y-22)*(y-22) < 5 Then tint = &H942F3D
                SetPixel img, x, y, tint
            End If
        Next
    Next
    Return img
End Function

Public Sub Halo(x As Double, y As Double, r As Double, tint As Integer)
    SetAlpha 0.08
    For n As Integer = 1 To 6
        Circle x, y, r*(0.5+n*0.12), tint
    Next
    SetAlpha 1
End Sub

Public Sub Sparkle(x As Double, y As Double, t As Double)
    SetAlpha Max(0.0, 1-t/0.6)
    For j As Integer = 0 To 15
        Dim r As Double = (105+35*(j Mod 3))*t
        Circle x+r*Cos(j*0.393), y+r*Sin(j*0.393)+80*t*t, 5-6*t, &HFFF1AC
    Next
    SetAlpha 1
End Sub

Public Sub NightSky(t As Double)
    Cls &H17224B
    For n As Integer = 0 To 98
        Rect 0, 54+n*5, 960, 5, RGB(CInt(29+n*1.94), CInt(37+n*0.94), CInt(88+n*0.75))
    Next
    For n As Integer = 1 To 86
        Dim x As Double = (n*317) Mod 960
        Dim y As Double = 65 + (n*173) Mod 276
        Dim r As Double = 1.5 + Sin(n+2*t)
        Line x-r, y, x+r, y, &HB8DDFF
        Line x, y-r, x, y+r, &HB8DDFF
    Next
    Halo 602, 164, 110, &HFFA5CA
    Circle 602, 164, 78, &HFFDEBC
    Circle 593, 156, 71, &HFFF3D6
    Circle 560, 151, 13, &HFFE6C9
    Circle 579, 131, 6, &HFFE6C9
    Circle 626, 201, 9, &HFFE6C9
    SetAlpha 0.45
    For n As Integer = 0 To 6
        Dim cx As Double = 110+n*148+27*Sin(t*0.23+n)
        Dim cy As Double = 225+43*Sin(n*1.4)
        Ellipse cx, cy, 97, 5, &HFCACC6
        Ellipse cx+18, cy-5, 42, 7, &HFCACC6
    Next
    SetAlpha 1
    For n As Integer = -1 To 9
        Dim px As Double = n*120
        Dim py As Double = 317+65*Sin(n*4.5)
        Triangle px-188, 476, px, py, px+147, 476, &H524478
        Triangle px, py, px+147, 476, px-34, 476, &H393968
    Next
    For n As Integer = 0 To 38
        Dim tx As Double = n*26
        Dim ty As Double = 351+54*Sin(n*0.39)+28*Cos(n*1.7)
        For k As Integer = 0 To 2
            Triangle tx-24-9*k, ty+87+36*k, tx, ty+30*k, tx+24+9*k, ty+87+36*k, &H22385C
        Next
    Next
    Rect 0, 452, 960, 48, &H22385C
End Sub

Public Sub Meadow(t As Double, px As Double, py As Double)
    Rect 0, 498, 960, 78, &H10263B
    For i As Integer = 0 To 60
        Dim x As Double = 16*i
        Ellipse x, 500, 18, CInt(5+3*Cos(i)), &H3FAB99
        Ellipse x, 507, 22, CInt(5+3*Sin(i)), &H215A63
        Line x, 498, x+4*Cos(i+t), 490+5*Sin(i), &H89E2B1
        If i Mod 4 = 1 Then Circle x, 487+4*Sin(i), 3, &HFFAF81
    Next
    SetAlpha 0.5
    Ellipse px, 499, 12+py*0.05, 5, &H192442
    SetAlpha 1
End Sub
