' yield_fuel_loop: a long pure loop is sliced by fuel checks and still computes the right sum
Dim i As Long
Dim total As Long
For i = 1 To 50000
    total += i
Next
Print total
