' yield_resume_loops_nested: outer-loop values, call results and Sub calls stay right in loops that suspend; an error after a resume keeps its line
' expect-error: 9 @ 40
Dim ticks As Integer = 0
Sub Tick(n As Integer)
    If n < 0 Then Tick n + 1
    Sleep 0
    ticks += n
End Sub
Function Nap(n As Integer) As Integer
    If n < 0 Then Return Nap(n + 1)
    Sleep 0
    Return n * 2
End Function
Function Weigh(n As Integer) As Long
    Dim total As Long
    Dim b As Long
    Dim r As Integer
    Dim c As Integer
    For r = 1 To n
        b = r * 100
        For c = 1 To 3
            Sleep 0
            total += b + c
        Next
    Next
    Return total
End Function
Dim w(4) As Integer
Dim i As Integer
Dim j As Integer
Dim acc As Integer = 0
For i = 1 To 3
    Tick i
    acc += Nap(i) + i
Next
Print Weigh(3); acc; ticks
For i = 0 To 6 Step 3
    For j = 0 To 1
        Sleep 0
        w(i + j) = i * 10 + j
        Print i + j; w(i + j)
    Next
Next
