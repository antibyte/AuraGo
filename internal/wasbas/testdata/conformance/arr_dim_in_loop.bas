' arr_dim_in_loop: an array declared in a loop body is fresh on every iteration
Dim k As Integer
For k = 1 To 3
    Dim tmp(2) As Integer
    tmp(k - 1) += k
    Print tmp(0); tmp(1); tmp(2)
Next
