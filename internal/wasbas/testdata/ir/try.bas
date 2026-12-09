' try: Try, Catch with a type and When, Finally with Return, Throw, Err and Exit Try
Function Half(d As Integer) As Integer
    Try
        Return 10 \ d
    Finally
        Print "f"; d
    End Try
End Function

Sub Check(n As Integer)
    If n < 0 Then Throw New Exception("neg")
    Print Half(n)
End Sub

Try
    Check(2)
    Check(0)
Catch e As RuntimeError When e.Number = 11
    Print Err.Number; " "; e.Message
    Try
        Check(-1)
    Catch
        Print Err.Description
        Exit Try
    End Try
Catch x As Exception
    Throw
End Try
Print "end"
