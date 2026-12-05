' arr_bubble_sort: sort eight numbers in place
Dim a(7) As Integer
Dim i As Integer, j As Integer, t As Integer
a(0) = 5: a(1) = 3: a(2) = 8: a(3) = 1: a(4) = 9: a(5) = 2: a(6) = 7: a(7) = 4
For i = 0 To 6
    For j = 0 To 6 - i
        If a(j) > a(j + 1) Then
            t = a(j): a(j) = a(j + 1): a(j + 1) = t
        End If
    Next
Next
For i = 0 To 7
    Print a(i);
Next
Print
