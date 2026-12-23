' The earliest delay resumes first and cancelling a timer runs its cleanup.
Async Function Later(ms As Integer, labelText As String) As Task(Of Integer)
    Try
        Sleep ms
        Print labelText
        Return ms
    Finally
        Print "done " & labelText
    End Try
End Function
Dim slow = Later(50, "slow")
Dim fast = Later(5, "fast")
Dim cancelled = Later(250, "cancel")
If Not slow.Done Then Print "waiting"
Print Await fast
cancelled.Cancel()
cancelled.Wait()
Print Await slow
Print Timer
