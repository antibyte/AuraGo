' ctl_syntax_daily: scoped counters, lazy selection, shifts, With and interpolation
Class Box
    Public Value As Integer
End Class
Function MakeBox() As Box
    Return New Box With {.Value = 3}
End Function
Dim total As Integer = 0
For i As Integer = 1 To 3
    total += i
Next i
While total < 8
    total += 1
End While
Dim zero As Integer = 0
Dim chosen As Integer = If(True, total, 1 \ zero)
Dim mask As Integer = 3
mask <<= 2
mask Or= 1
mask And= 13
mask Xor= 1
mask >>= 1
With MakeBox()
    .Value += chosen
    Print .Value
End With
Print mask
Dim fps As Double = 12.5
Print $"fps {fps:F2}"
