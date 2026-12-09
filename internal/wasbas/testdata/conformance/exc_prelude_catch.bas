' exc_prelude_catch: errors raised inside prelude code reach a user Try (Part E change request 12)
Dim q As New Queue(Of Integer)
Dim xs As New List(Of Integer)
Dim got As Integer
Dim zero As Integer
q.Enqueue(4)
got = q.Dequeue()
Try
    got = q.Dequeue()
    Print "never"
Catch e As RuntimeError
    Print "dequeue: " & e.Number & " " & e.Message & " got " & got
End Try
xs.Add(30)
xs.Add(10)
xs.Add(20)
Try
    got = xs(3)
Catch e As RuntimeError When e.Number = 9
    Print "item: " & e.Number & " count " & xs.Count
End Try
Try
    xs.Sort(Function(a, b) (a - b) \ zero)
Catch e As RuntimeError
    Print "sort: " & e.Number & " first " & xs(0)
End Try
Try
    got = xs.RemoveAll(Function(v) v \ zero > 0)
Catch e As RuntimeError
    Print "removeall: " & e.Number & " count " & xs.Count
End Try
Print "sum " & (xs(0) + xs(1) + xs(2))
