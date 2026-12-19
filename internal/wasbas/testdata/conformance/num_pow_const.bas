' num_pow_const: x ^ 2, x ^ 3 and x ^ 4 with a constant exponent keep the value of the general power
Dim calls As Integer
Function Next1() As Double
    calls = calls + 1
    Next1 = calls + 0.5
End Function
Dim d As Double = -1.5
Dim i As Integer = -7
Dim l As Long = 3000000
Dim s As Single = 1.1
Dim z As Double = 0
Print d ^ 2
Print d ^ 3
Print d ^ 4
Print i ^ 2
Print i ^ 3
Print i ^ 4
Print l ^ 2
Print l ^ 3
Print s ^ 2
Print s ^ 3
Print s ^ 4
Print 0.1 ^ 2 = 0.1 * 0.1
Print (z ^ 3) * -1
Print z ^ 2
Print Next1() ^ 3
Print calls
Print Next1() ^ 2.0
Print calls
Print Next1() ^ 4
Print calls
Print d ^ 2.5
Print d ^ 5
Print 1E100 ^ 3
Print -1E100 ^ 3
d = 1.0000001
Print d ^ 4
Print (2 ^ 31) ^ 2
d ^= 2
Print d
