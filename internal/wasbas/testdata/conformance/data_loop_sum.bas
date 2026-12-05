' data_loop_sum: read a count followed by that many values
Dim count As Integer
Dim v As Double
Dim total As Double
Dim i As Integer
Read count
For i = 1 To count
    Read v
    total += v
Next
Print count; total; total / count
Data 4
Data 0.5, 1.25, 2, 4.25
