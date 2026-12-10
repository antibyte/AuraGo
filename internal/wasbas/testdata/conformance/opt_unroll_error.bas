' opt_unroll_error: an error in iteration 3 of a fully unrolled loop reports the body's line
' expect-error: 9 @ 13
Sub Fill()
    Dim a(2) As Integer
    Dim k As Integer
    Dim t As Integer = 0
    For k = 0 To 2
        a(k) = k * 3
        t = t + a(k)
    Next
    Print t
    For k = 1 To 5
        a(k) = k
    Next
    Print "not reached"
End Sub

Fill
