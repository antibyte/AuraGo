' opt_inline_error_line: a division by zero inside an inlined Function reports the Function's line
' expect-error: 11 @ 5
Function Share(total As Integer, parts As Integer) As Integer
    Dim r As Integer
    r = total \ parts
    Share = r
End Function

Dim k As Integer
For k = 2 To 0 Step -1
    Print Share(12, k)
Next
Print "not reached"
