' ctl_end_in_sub: End inside a procedure stops the whole program
' expect-exit: 7
Sub Finish(code As Integer)
    Print "finishing"
    End code
End Sub
Dim i As Integer
For i = 1 To 5
    Print i
    If i = 2 Then Finish 7
Next
