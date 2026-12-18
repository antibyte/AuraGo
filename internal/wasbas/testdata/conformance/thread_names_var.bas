' thread_names_var: Thread and Parallel as plain variables, a loop variable and a member of a program without threads
Class Slot
    Public Thread As Integer
    Public Channel As Integer
    Sub Parallel()
        Print "slot " & (Thread + Channel)
    End Sub
End Class
Dim Thread As Integer
Dim Parallel As Integer
Thread = 5
Print Thread
Parallel = 2
Parallel += 1
Print Parallel
Dim i As Integer
For Thread = 1 To 3
    Print Thread;
Next
Print
For i = 1 To Parallel
    Print i;
Next
Print
Dim s As New Slot()
s.Thread = 1
s.Channel = 2
s.Parallel()
