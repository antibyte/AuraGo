' opt_divmod_checked: Mod succeeds before checked division raises at its own statement
' expect-error: 6 @ 10
Option Checked On
Dim x, y, m, q As Integer
Dim i As Integer
For i = 1 To 2
    x = -2147483647 - 1
    y = i - 3
    m = x Mod y
    q = x \ y
    Print m
    Print q
Next
