' AI without a provider: readiness is False, every job is unavailable (92) and the text checks still raise 5.
' Opens a door.
Tool Sub Open(target As String)
    Print "open " & target
End Sub
Print AiWait() & " " & AiReady() & " " & AiProgress()
Try
    Dim v() As Single = Embed("x")
    Print "no error"
Catch e As RuntimeError
    Print "embed " & e.Number & " " & AiReason()
End Try
Dim j As Job(Of Single()) = StartEmbed("x")
Print j.Done & " " & j.Success
Try
    Dim w() As Single = j.Result
    Print "no error"
Catch e As RuntimeError
    Print "result " & e.Number & " " & AiReason()
End Try
Try
    Dim u() As Single = Embed("")
    Print "no error"
Catch e As RuntimeError
    Print "empty " & e.Number
End Try
Try
    Dim r As Understanding = Understand("open the door", Open)
    Print "no error"
Catch e As RuntimeError
    Print "understand " & e.Number & " " & AiReason()
End Try
