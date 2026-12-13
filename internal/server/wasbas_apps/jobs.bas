' A job is valid until HostClose. Copy its result or explain the error first.
' Each form has a Status label and can stop a sequence on the first failure.
Dim succeeded As Boolean

Public Function Completed() As Boolean
    Return succeeded
End Function

Public Function FinishJob(ticket As Integer) As String
    Dim response As String
    GuiSet "Status", "Caption", "Working..."
    Do While HostState(ticket) = "pending"
        Sleep 20
    Loop
    succeeded = HostState(ticket) = "done"
    If succeeded Then
        response = HostResult(ticket)
        GuiSet "Status", "Caption", "Done"
    Else
        GuiSet "Status", "Caption", "Request failed  /  " & HostError(ticket)
    End If
    HostClose ticket
    Return response
End Function
