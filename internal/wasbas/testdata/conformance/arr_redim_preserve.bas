' arr_redim_preserve: ReDim Preserve keeps the values in the common index range, also when the lower bound moves
Dim a() As Integer
Dim i As Integer
ReDim a(1 To 3)
For i = 1 To 3
    a(i) = i * 10
Next
ReDim Preserve a(1 To 5)
For i = 1 To 5
    Print a(i);
Next
Print
ReDim Preserve a(2 To 4)
For i = 2 To 4
    Print a(i);
Next
Print
ReDim Preserve a(1)
Print UBound(a); a(0); a(1)
