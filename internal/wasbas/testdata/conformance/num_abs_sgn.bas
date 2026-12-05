' num_abs_sgn: Abs keeps the type (the Integer minimum wraps); Sgn gives -1, 0 or 1
Dim m As Integer = -2147483647 - 1
Dim l As Long = -5000000000
Print Abs(-5)
Print Abs(-2.5)
Print Abs(m)
Print Sgn(-7)
Print Sgn(0)
Print Sgn(0.25)
Print Abs(l); Sgn(l)
