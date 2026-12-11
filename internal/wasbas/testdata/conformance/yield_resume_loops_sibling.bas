' yield_resume_loops_sibling: values of an earlier loop and of an outer loop header stay right after a Sleep in the innermost loop
Function Probe(n As Integer) As Double
    Dim i As Integer
    Dim c As Integer
    Dim j As Integer
    Dim s As Long
    Dim d As Double
    Dim t As String
    Dim oc As Long
    Dim k As Long
    Dim m As Integer
    For i = 1 To n
        s += i * 3
        d += i / 2
        t = t + Chr(64 + i)
    Next
    Print "A"; i; s; d; t
    m = 0
    c = 1
    Do While c <= 3
        oc += c * 10
        For j = 1 To 2
            Sleep 0
            k += s + oc + c * j + i
            d += 0.25
            Print c; j; oc; k; d; t
        Next
        m += j
        c += 1
    Loop
    Print "C"; c; oc; m; j; k; d; t; i; s
    Return d + s + k + oc + c + m + i + Len(t)
End Function
Dim r As Double
r = Probe(3)
Print r
r = Probe(1)
Print r
