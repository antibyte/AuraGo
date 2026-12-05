' arr_basic: Dim a(5) covers 0 To 5 and starts zeroed
Dim a(5) As Integer
Dim i As Integer
Print a(3)
For i = 0 To 5
    a(i) = i * i
Next
For i = 0 To 5
    Print a(i);
Next
Print
Print LBound(a); UBound(a)
