' ctl_if_nested: nested block Ifs inside nested loops
Dim a As Integer
Dim b As Integer
For a = 0 To 1
    For b = 0 To 1
        If a = 1 Then
            If b = 1 Then
                Print "both"
            Else
                Print "a only"
            End If
        ElseIf b = 1 Then
            Print "b only"
        Else
            Print "none"
        End If
    Next
Next
