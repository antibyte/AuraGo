Function ChatMessage(payload As String) As String
    Dim textValue As String = Trim(JsonGet(payload, "/text"))
    If Len(textValue) < 1 Or Len(textValue) > 240 Then Return "{""error"":""length""}"
    If InStr(textValue, Chr(10)) > 0 Or InStr(textValue, Chr(13)) > 0 Then Return "{""error"":""line""}"
    Dim ticket As Integer = ChannelBroadcast("lobby", ServerUser() & ": " & textValue)
    If HostState(ticket) <> "done" Then Return "{""error"":""broadcast""}"
    HostClose ticket
    Return "{""ok"":true}"
End Function
