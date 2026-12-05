' proc_return_in_sub: Return without a value leaves a Sub
Sub Check(n As Integer)
    If n < 0 Then
        Print "negative"
        Return
    End If
    Print "ok"; n
End Sub
Check 5
Check -1
Check 0
