' num_single_vs_double: the same sums in Single and in Double precision
Dim s As Single
Dim d As Double
Dim h As Single = 0.5
Dim i As Integer
For i = 1 To 10
    s += h
    d += 0.5
Next
Print s; d
Dim a As Single = 0.1
Dim b As Single = 0.2
Print a + b; 0.1 + 0.2
