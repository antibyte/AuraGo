' opt_unroll_exit: a short loop with Exit For has two exits, is not unrolled and stays correct
Function FirstOver(limit As Integer) As Integer
    Dim k As Integer
    Dim r As Integer = -1
    For k = 1 To 6
        If k * k > limit Then
            r = k
            Exit For
        End If
    Next
    FirstOver = r
End Function

Print FirstOver(10)
Print FirstOver(100)
Print FirstOver(3)
