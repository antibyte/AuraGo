' ctl_if_block: block If with ElseIf and Else
Dim n As Integer
For n = 1 To 4
    If n = 1 Then
        Print "one"
    ElseIf n = 2 Then
        Print "two"
    ElseIf n = 3 Then
        Print "three"
    Else
        Print "many"
    End If
Next
