' exc_rtlib_strings: string builtins raise error 5 inside the runtime library, and Try catches it
Function Attempt(op As Integer, n As Integer) As String
    Dim s As String = "abc"
    Dim r As String
    Try
        Select Case op
            Case 1
                r = Mid(s, n)
            Case 2
                r = Left(s, n)
            Case 3
                r = Right(s, n)
            Case 4
                r = Chr(n * 33)
            Case 5
                r = String(n, "x")
            Case 6
                r = "[" & Space(n) & "]"
            Case 7
                r = "pos " & InStr(n, s, "c")
            Case 8
                r = "code " & Asc(Left(s, n + 1))
        End Select
    Catch e As RuntimeError
        r = "error " & e.Number
    End Try
    Return r
End Function
Dim k As Integer
For k = 1 To 8
    Print k & " good: " & Attempt(k, 2) & " | bad: " & Attempt(k, -1)
Next
Print Err.Number & " " & Err.Description
