' err_cint_overflow: CInt is valid below 2147483647.5; that value itself raises error 6
' expect-error: 6 @ 6
Dim d As Double = 2147483647.25
Print CInt(d)
d = 2147483647.5
Print CInt(d)
