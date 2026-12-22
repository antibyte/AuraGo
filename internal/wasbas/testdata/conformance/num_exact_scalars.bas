' Exact scalar boundaries, comparison and passage through a procedure.
Function Tax(amount As Decimal) As Decimal
    Return amount * 0.1D
End Function
Dim count As UInteger = 4294967295UI
Dim big As ULong = 18446744073709551615UL
Dim p As Decimal = 0.1D
Dim q As Decimal = 0.2D
Dim letter As Char = "a"
Dim stamp As Date = #2024-02-29#
Print count; big
Print count < big; big > 1UL
Print p + q; Tax(19.95D)
Print letter; letter < "z"c
Print stamp; stamp < #2025-01-01#
