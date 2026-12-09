' exc_catch_runtime: errors 11, 9, 6 and 91 in a callee become catchable RuntimeErrors
Class Box
    Public Count As Integer
End Class
Function Fail(kind As Integer) As Integer
    Dim a(2) As Integer
    Dim d As Integer
    Dim big As Long = 3000000000
    Dim b As Box
    Select Case kind
        Case 1
            Return 7 \ d
        Case 2
            Return a(kind + 1)
        Case 3
            Return CInt(big)
        Case 4
            Return b.Count
    End Select
    Return kind * 10
End Function
Dim k As Integer
Dim r As Integer
For k = 1 To 5
    Try
        r = Fail(k)
        Print "kind " & k & " gives " & r
    Catch e As RuntimeError
        Print "kind " & k & " error " & e.Number & ": " & e.Message
        Print "err " & Err.Number & " " & Err.Description
    End Try
Next
Print "done"
