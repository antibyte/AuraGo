' io_line_input_loop: a line read into a local before a loop keeps its string across the loop's fuel checks
Sub Show()
    Dim s As String
    Line Input s
    Dim i As Integer
    For i = 1 To 3
        Print s; i
    Next
End Sub

Function Twice() As String
    Dim s As String
    Line Input s
    Dim i As Integer
    Dim r As String
    For i = 1 To 2
        r = r & s
    Next
    Twice = r
End Function

Show
Print Twice()
