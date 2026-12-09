' exc_lambda_unwind: exceptions thrown inside lambdas unwind through List.Sort, RemoveAll and closure calls
Class NoEights
    Inherits Exception
    Sub New()
        MyBase.New("no eights")
    End Sub
End Class
Dim compares As Integer
Dim checks As Integer
Dim total As Integer
Dim nums As New List(Of Integer)
For Each n0 As Integer In {5, 3, 8, 1}
    nums.Add(n0)
Next
Dim cmp As Function(Integer, Integer) As Integer = Function(a, b)
                                                       compares += 1
                                                       If a = 8 OrElse b = 8 Then Throw New NoEights()
                                                       Return a - b
                                                   End Function
Try
    nums.Sort(cmp)
Catch e1 As NoEights
    Print "sort stopped: " & e1.Message & " after " & compares & " compares"
End Try
Dim order As String
For Each n1 As Integer In nums
    order &= " " & n1
Next
Print "order" & order
Dim pick As Function(Integer) As Boolean = Function(c)
                                               checks += 1
                                               If c = 8 Then Throw New Exception("hit 8")
                                               Return c < 4
                                           End Function
Try
    Print nums.RemoveAll(pick)
Catch e2 As Exception
    Print "removeall stopped at " & Mid(e2.Message, 5) & " after " & checks & " checks, count " & nums.Count
End Try
Dim missing As Function(Integer) As Integer
Try
    Print missing(1)
Catch e3 As RuntimeError
    Print "nothing " & e3.Number & " " & e3.Message
End Try
Dim tick As Sub(Integer) = Sub(t)
                               If t Mod 3 = 0 Then Throw New Exception("skip")
                               total += t
                           End Sub
Dim i As Integer
For i = 1 To 7
    Try
        tick(i)
    Catch e4 As Exception
        Print e4.Message & " tick " & i
    End Try
Next
Print "total " & total
Dim safeDiv As Function(Integer, Integer) As Integer = Function(p, q)
                                                           Try
                                                               Print "  in " & p
                                                               Return p \ q
                                                           Finally
                                                               Print "  out " & q
                                                           End Try
                                                       End Function
Try
    Print safeDiv(12, 4) + safeDiv(3, 0)
Catch e5 As RuntimeError
    Print "div " & e5.Number
End Try
