Function AddScore(payload As String) As String
    Dim points As Integer
    Dim ticket As Integer
    points = Val(JsonGet(payload, "/points"))
    If points < 0 Or points > 100000 Then
        Return "{""error"":""invalid_score""}"
    End If
    ticket = DbOpen("game")
    If HostState(ticket) <> "done" Then Return "{""error"":""storage""}"
    HostClose ticket
    ticket = DbInsert("game", "scores", payload)
    If HostState(ticket) <> "done" Then Return "{""error"":""insert""}"
    HostClose ticket
    ticket = DbQuery("game", "top_scores")
    If HostState(ticket) <> "done" Then Return "{""error"":""read""}"
    Dim result As String = HostResult(ticket)
    HostClose ticket
    Return result
End Function
