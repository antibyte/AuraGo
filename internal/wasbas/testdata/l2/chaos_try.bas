' chaos_try: suspensions inside Try, Catch and Finally keep the exception, Err and the pending action
Dim trail As String
Function Risky(n As Integer) As Integer
    Dim d As Integer
    Sleep 1
    If n = 2 Then Throw New Exception("bad " & n)
    Return 100 \ (d + n - 3)
End Function
Function Guarded(n As Integer) As String
    Dim r As String
    Try
        r = "ok " & Risky(n)
    Catch e As RuntimeError
        Sleep 0
        r = "rt " & e.Number & " " & Err.Description
    Catch e As Exception
        Sleep 1
        r = "ex " & e.Message
    Finally
        Sleep 0
        trail &= "f" & n
    End Try
    Return r
End Function
Dim i As Integer
Dim got As Integer
Dim saved As Exception
For i = 1 To 4
    Print Guarded(i)
Next
Try
    Try
        got = Risky(2)
    Catch e As Exception
        saved = e
        Sleep 1
        Throw
    End Try
Catch again As Exception
    Sleep 0
    Print "same " & (again Is saved) & " " & again.Message & " " & Err.Number
End Try
For i = 1 To 5
    Try
        If i = 3 Then Exit For
        trail &= "<" & i & ">"
    Finally
        Sleep 0
        trail &= "."
    End Try
Next
Print trail & " i=" & i
Dim s As Long
Try
    For i = 1 To 2000
        s = s + i
    Next
    Sleep 1
    Print Mid("abc", i - 2001)
Catch e As RuntimeError
    Print "sum " & s & ", error " & e.Number
End Try
