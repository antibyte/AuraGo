' yield_resume_loops_module: module-level values of a finished loop stay right after a Sleep in a later loop and a sleeping Sub
Dim ticks As Long
Dim i As Integer
Dim j As Integer
Dim s As Long
Dim d As Double
Dim t As String
Dim k As Long
Sub Nap(n As Integer)
    Sleep 0
    ticks += n * 7
End Sub
For i = 1 To 4
    s += i * i
    d += i / 4
    t = t + Str(i)
Next
Print "A"; i; s; d; t
For j = 1 To 3
    Sleep 0
    Nap j
    k += s + j * i + ticks
    d += 0.5
    t = t + "y"
    Print j; k; d; t; ticks
Next
Print "B"; i; s; j; k; d; t; ticks
