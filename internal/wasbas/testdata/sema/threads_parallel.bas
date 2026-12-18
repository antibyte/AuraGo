' threads_parallel: the Parallel For rules WB2606-WB2609 (threads design section 2.3)
Dim a(9) As Integer
Dim m(9, 3) As Integer
Dim g As Integer
Dim s As Long
Dim i As Integer
Dim d As Double
Dim k As Integer
Parallel For i = 0 To 9
    If i = 5 Then Exit For ' expect: WB2606 @10:19
Next
Parallel For i = 0 To 9
    g = i ' expect: WB2607 @13:5
Next
Parallel For d = 0 To 9 ' expect: WB2608 @15:1
    s += 1
Next
Parallel For i = 1 To 9
    a(i) = a(i - 1) ' expect: WB2609 @19:12
Next
Parallel For i = 0 To 9
    Dim f = Function(x As Integer) x + i ' expect: WB2606 @22:13
Next
Parallel For i = 0 To 9
    Dim t As Integer = i * 2
    For k = 0 To 3
        m(i, k) = t + k + UBound(m, 2)
    Next
    s += t
Next
Parallel For i = 0 To 9
    s += i ' expect: WB2607 @32:5
    Print s
Next
