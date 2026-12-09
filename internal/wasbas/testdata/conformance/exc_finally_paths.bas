' exc_finally_paths: Finally runs on the normal path, on exceptions, Exit, Continue and Return
Dim trace As String
Function Early(n As Integer) As Integer
    Try
        If n > 0 Then Return n * 2
        trace &= "[body]"
    Finally
        trace &= "[fin " & n & "]"
    End Try
    Return -1
End Function
Sub Walk(n As Integer)
    Try
        Try
            If n = 1 Then Exit Sub
            If n = 2 Then Exit Try
            trace &= "[inner]"
        Finally
            trace &= "[f1]"
        End Try
        trace &= "[after]"
    Finally
        trace &= "[f2]"
    End Try
End Sub
Dim r As Integer
r = Early(3)
Print r & " " & trace
trace = ""
r = Early(0)
Print r & " " & trace
Dim m As Integer
For m = 1 To 3
    trace = ""
    Walk(m)
    Print m & " " & trace
Next
trace = ""
Dim i As Integer
For i = 1 To 5
    Try
        If i = 2 Then Continue For
        If i = 4 Then Exit For
        trace &= "<" & i & ">"
    Finally
        trace &= "f" & i
    End Try
Next
Print trace & " i=" & i
trace = ""
Try
    Try
        trace &= "a"
        Dim z As Integer
        z = 1 \ (i - i)
    Finally
        trace &= "b"
    End Try
Catch e As RuntimeError
    trace &= "c" & e.Number
Finally
    trace &= "d"
End Try
Print trace
