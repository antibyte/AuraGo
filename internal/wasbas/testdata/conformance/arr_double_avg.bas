' arr_double_avg: a Double array, its sum and its average
Dim v(3) As Double
Dim s As Double
Dim i As Integer
v(0) = 1.5: v(1) = 2.25: v(2) = 0.75: v(3) = 3.5
For i = 0 To 3
    s += v(i)
Next
Print s
Print s / 4
