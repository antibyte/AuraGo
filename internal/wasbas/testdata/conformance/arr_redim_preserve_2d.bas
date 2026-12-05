' arr_redim_preserve_2d: ReDim Preserve of a two-dimensional array keeps elements by index
Dim m(,) As Integer
Dim r As Integer, c As Integer
ReDim m(1, 1)
For r = 0 To 1
    For c = 0 To 1
        m(r, c) = (r + 1) * 10 + c + 1
    Next
Next
ReDim Preserve m(2, 2)
For r = 0 To 2
    For c = 0 To 2
        Print m(r, c);
    Next
    Print
Next
