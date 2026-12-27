' opt_divmod_pair: both operation orders, independent signs and wrapping MinInt / -1
Option Checked Off
Dim a(3), b(3) As Integer
Dim c(3) As Long
a(0) = -2147483647 - 1
c(0) = -9223372036854775807 - 1
b(0) = -1
a(1) = -23
c(1) = -23
b(1) = 5
a(2) = 23
c(2) = 23
b(2) = -5
a(3) = -23
c(3) = -23
b(3) = -5
Dim i, x, y, q, m As Integer
Dim wide, d, rest, quotient As Long
For i = 0 To 3
    x = a(i)
    y = b(i)
    q = x \ y
    m = x Mod y
    wide = c(i)
    d = y
    rest = wide Mod d
    quotient = wide \ d
    Print q
    Print m
    Print rest
    Print quotient
Next
