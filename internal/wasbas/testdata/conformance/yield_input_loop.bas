' yield_input_loop: values read by Input survive the suspensions of the later reads
Dim a As Integer, b As Integer, c As Integer
Input a
Input b
Input c
Print a + b + c; a * b * c
