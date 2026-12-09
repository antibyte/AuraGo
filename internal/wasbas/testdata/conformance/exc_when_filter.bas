' exc_when_filter: When picks among Catch clauses after the type test; the first match wins
Function Pick(n As Integer) As String
    Dim d As Integer
    Dim q As Integer
    Dim a(1) As Integer
    Dim r As String = "no error"
    Try
        If n = 1 Then q = n \ d
        If n = 2 Then a(n) = 1
        If n = 3 Then Throw New Exception("plain " & n)
        If n = 4 Then Throw New Exception("abc")
    Catch e As RuntimeError When e.Number = 9
        r = "nine"
    Catch e As RuntimeError When e.Number > 100
        r = "big"
    Catch e As RuntimeError
        r = "runtime " & e.Number
    Catch e As Exception When Len(e.Message) > 5
        r = "long " & e.Message
    End Try
    Return r
End Function
Dim i As Integer
Dim s As String
For i = 0 To 4
    Try
        s = Pick(i)
        Print i & ": " & s
    Catch e As Exception
        Print i & ": passed on " & e.Message & " " & Err.Number
    End Try
Next
