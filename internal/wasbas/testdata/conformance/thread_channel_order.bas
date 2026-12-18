' thread_channel_order: receivers are served in the order in which they started to wait, main included
Function Taker(ch As Channel(Of String)) As String
    Return ch.Receive()
End Function
Sub Feeder(ch As Channel(Of String))
    ch.Send "one"
    ch.Send "two"
End Sub
Dim ch As New Channel(Of String)
Dim t = Thread Taker(ch)
Dim f = Thread Feeder(ch)
Dim first As String = ch.Receive()
Print "main " & first
Print "worker " & t.Result
Print "empty " & ch.Available
