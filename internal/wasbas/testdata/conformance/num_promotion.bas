' num_promotion: mixed operands promote to the wider type (Integer < Long < Single < Double)
Dim i As Integer = 2147483647
Dim l As Long = 1
Dim d As Double = 0.5
Dim s As Single = 0.5
Print i + l
Print i + d
Print s + d
Print l + s
