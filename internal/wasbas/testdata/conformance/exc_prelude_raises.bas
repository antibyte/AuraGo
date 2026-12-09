' exc_prelude_raises: errors raised inside prelude collections are caught as RuntimeError with their numbers and messages
Dim xs As New List(Of Integer)
Dim got As Integer
xs.Add(1)
Try
    got = xs(1)
Catch e1 As RuntimeError
    Print "list " & e1.Number & ": " & e1.Message
End Try
Dim ages As New Map(Of String, Integer)
ages("ann") = 31
Try
    got = ages("bob")
Catch e2 As RuntimeError When e2.Number = 9
    Print "map " & e2.Number & " err " & Err.Number & " " & Err.Description
End Try
Dim waiting As New Queue(Of String)
Dim piles As New Stack(Of Double)
Dim word As String
Dim num As Double
Dim k As Integer
For k = 1 To 3
    Try
        Select Case k
            Case 1
                word = waiting.Dequeue()
            Case 2
                word = waiting.Peek()
            Case Else
                num = piles.Pop()
        End Select
        Print "no error " & word & num
    Catch e3 As RuntimeError
        Print "empty " & k & " -> " & e3.Number & " " & e3.Message
    End Try
Next
Try
    xs.RemoveAt(5)
Catch
    Print "catch-all " & Err.Number
End Try
Dim fin As Integer
Try
    xs.Insert(0, 7)
Catch e4 As RuntimeError
    Print "not reached " & e4.Number
Finally
    fin += 1
End Try
Print "finally count " & fin & " items " & xs.Count
Try
    Try
        got = xs(10)
    Finally
        Print "inner finally"
    End Try
Catch e5 As RuntimeError
    Print "outer " & e5.Message
End Try
Print "err " & Err.Number & " " & Err.Description & " got " & got
