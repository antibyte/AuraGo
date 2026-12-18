' thread_deadlock: main waits on a channel that no thread will fill
' expect-error: 81 @ 8
Sub Idle(ch As Channel(Of Integer))
    Dim v As Integer = ch.Receive()
End Sub
Dim ch As New Channel(Of Integer)
Thread Idle(ch): Print "waiting"
Print ch.Receive()
