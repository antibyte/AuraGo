' err_clng_narrow: CInt of a Long outside the Integer range raises error 6
' expect-error: 6 @ 6
Dim l As Long = 2147483647
Print CInt(l)
l = l + 1
Print CInt(l)
