' parallel_for: sum and Max reductions, written rows, loop variables after the loop, UseCores 1 against all cores, the lowest failing chunk
Function Cell(y As Integer, x As Integer) As Integer
    Return y * 10 + x
End Function
Function Check(y As Integer) As Integer
    If y = 70 Or y = 30 Then Return 1 \ (y - y)
    Return y
End Function
Dim grid(99, 9) As Integer
Dim total As Long
Dim best As Integer
Dim pass As Integer
Dim y As Integer
Dim x As Integer
For pass = 1 To 2
    If pass = 1 Then UseCores 1 Else UseCores CpuCount()
    total = 0
    best = -1
    Parallel For y = 0 To 99
        For x = 0 To 9
            grid(y, x) = Cell(y, x)
            total += grid(y, x)
            best = Max(best, grid(y, x))
        Next
    Next
    Print "pass " & pass & " total " & total & " best " & best & " y " & y & " x " & x
    Print "rows " & grid(0, 0) & " " & grid(50, 5) & " " & grid(99, 9)
Next
Dim hits As Integer
Parallel For y = 99 To 0 Step -3
    hits += 1
Next
Print "step " & hits & " y " & y
Try
    Parallel For y = 0 To 99
        total += Check(y)
    Next
Catch e As RuntimeError
    Print "failed " & e.Number & " line " & e.Line
End Try
