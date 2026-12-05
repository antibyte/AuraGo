' err_intdiv_rounded_zero: float operands of \ are rounded first, so 0.4 becomes a zero divisor
' expect-error: 11 @ 6
Dim x As Double = 5
Dim y As Double = 0.4
Print x \ 0.6
Print x \ y
