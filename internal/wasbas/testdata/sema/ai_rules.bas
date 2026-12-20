' ai_rules: AI calls stay out of threads (WB2603); Similarity is pure and may run there.
' Opens a door.
Tool Sub Open(item As String)
End Sub
Function Asks(n As Integer) As Integer
    Dim u As Understanding = Understand("open the door", Open)
    Return n
End Function
Function Embeds(n As Integer) As Integer
    Dim v() As Single = Embed("a door")
    Return n
End Function
Function Waits(n As Integer) As Integer
    Dim j As Job(Of Single()) = StartEmbed("a door")
    Dim v() As Single = j.Result
    Return n
End Function
Function Readies(n As Integer) As Integer
    If AiReady() Then Return 1
    Return n
End Function
Function Sims(n As Integer) As Integer
    Dim a(1) As Single
    Dim b(1) As Single
    Return CInt(Similarity(a, b))
End Function
Dim t1 = Thread Asks(1) ' expect: WB2603 @27:10
Dim t2 = Thread Embeds(1) ' expect: WB2603 @28:10
Dim t3 = Thread Waits(1) ' expect: WB2603 @29:10
Dim t4 = Thread Readies(1) ' expect: WB2603 @30:10
Dim t5 = Thread Sims(1)
Function ReadsModel(n As Integer) As Integer
    If LlmReady() Then Return 1
    Return n
End Function
Dim t6 = Thread ReadsModel(1) ' expect: WB2603 @36:10
