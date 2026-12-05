' type_dim_in_loop: a TYPE declared in a loop body is re-initialized on every iteration
Type Acc
    total As Integer
End Type
Dim i As Integer
For i = 1 To 3
    Dim a As Acc
    a.total += i
    Print a.total;
Next
Print
