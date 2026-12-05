' ctl_if_single: single-line If with and without Else, with two statements, and numeric conditions
Dim x As Integer = 5
If x > 3 Then Print "big"
If x > 9 Then Print "huge"
If x Mod 2 = 0 Then Print "even" Else Print "odd"
If x = 5 Then Print "a"; : Print "b"
If x Then Print "nonzero"
If 0 Then Print "never" Else Print "zero is false"
