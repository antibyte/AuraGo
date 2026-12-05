' math_sqr_exact: Sqr of exact squares and an integer square root via Int and CLng
Dim x As Integer
Dim n As Long = 1000000
Dim r As Long
For x = 1 To 5
    Print Sqr(x * x * 9);
Next
Print
r = CLng(Int(Sqr(n)))
Print r; r * r = n
