' err_sqr_negative: Sqr of a negative number raises error 5
' expect-error: 5 @ 6
Dim x As Double = 4
Print Sqr(x)
x = -x
Print Sqr(x)
