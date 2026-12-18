' thread_channel: a producer and a consumer thread, channels as arguments, objects on a channel, Available
Class Item
    Public Name As String
    Public Count As Integer
End Class
Sub Producer(ch As Channel(Of String), n As Integer)
    Dim i As Integer
    For i = 1 To n
        ch.Send "item " & i
    Next
    ch.Send ""
End Sub
Function Collect(src As Channel(Of String), dst As Channel(Of Item)) As Integer
    Dim total As Integer = 0
    Dim s As String = src.Receive()
    Do While s <> ""
        Dim obj As New Item()
        obj.Name = UCase(s)
        obj.Count = Len(s)
        dst.Send obj
        total += 1
        s = src.Receive()
    Loop
    Return total
End Function
Dim words As New Channel(Of String)
Dim items As New Channel(Of Item)
Print "empty " & words.Available
Dim p = Thread Producer(words, 3)
Dim c = Thread Collect(words, items)
Dim k As Integer
For k = 1 To 3
    Dim got As Item = items.Receive()
    Print got.Name & " " & got.Count
Next
Print "collected " & c.Result & " producer " & p.Result
Dim local As New Channel(Of Integer)
local.Send 41
Print "local " & local.Available & " " & (local.Receive() + 1) & " " & local.Available
