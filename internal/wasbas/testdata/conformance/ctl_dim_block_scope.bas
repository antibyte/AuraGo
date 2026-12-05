' ctl_dim_block_scope: a Dim inside a block is re-initialized every time it runs
Dim i As Integer
For i = 1 To 3
    Dim t As Integer
    Dim u As Integer = 10
    t += i
    u += i
    Print t; u
Next
