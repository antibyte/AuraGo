' ctl_for_nested_exit: Exit For leaves only the inner loop; Continue For goes to the next value
Dim i As Integer
Dim j As Integer
For i = 1 To 3
    For j = 1 To 3
        If j = 2 Then Continue For
        If i = 2 Then Exit For
        Print i * 10 + j;
    Next
Next
Print
