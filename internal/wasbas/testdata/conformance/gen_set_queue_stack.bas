' gen_set_queue_stack: Set keeps insertion order without duplicates, Queue is first in first out and Stack last in first out
Dim seen As New Set(Of String)
Dim trace As String
For Each wd As String In {"to", "be", "or", "not", "to", "be"}
    If seen.Add(wd) Then
        trace &= " +" & wd
    Else
        trace &= " =" & wd
    End If
Next
Print "words" & trace & " count " & seen.Count
Print seen.Contains("or") & " " & seen.Remove("or") & " " & seen.Contains("or") & " " & seen.Remove("or")
Dim uniq As List(Of String) = seen.ToList()
Dim joined As String
For Each u As String In uniq
    joined &= " " & u
Next
Print "set" & joined
seen.Clear()
Print "cleared " & seen.Count & " " & seen.Add("to")
Dim waiting As New Queue(Of Integer)
Dim k As Integer
For k = 1 To 4
    waiting.Enqueue(k * k)
Next
Print "queue " & waiting.Count & " peek " & waiting.Peek()
Dim drained As String
Do While waiting.Count > 0
    drained &= " " & waiting.Dequeue()
Loop
Print "drained" & drained
waiting.Enqueue(7)
waiting.Enqueue(8)
Print waiting.Dequeue() & " " & waiting.Count
waiting.Clear()
Print "queue empty " & waiting.Count
Dim plates As New Stack(Of String)
plates.Push("red")
plates.Push("green")
plates.Push("blue")
Print "top " & plates.Peek() & " size " & plates.Count
Dim popped As String
Do While plates.Count > 0
    popped &= " " & plates.Pop()
Loop
Print "popped" & popped
plates.Push("solo")
plates.Clear()
Print "stack empty " & plates.Count
Dim ring As New Queue(Of String)
Dim taken As String
For k = 1 To 50
    ring.Enqueue("j" & k)
    If k Mod 3 = 0 Then taken = ring.Dequeue()
Next
Print ring.Count & " " & ring.Peek() & " " & taken
