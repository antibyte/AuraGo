' ctl_goto_lineno: numeric line labels as GoTo targets
Dim i As Integer
10 i += 1
20 If i < 3 Then GoTo 10
30 Print "i ="; i
GoTo 50
40 Print "skipped"
50 Print "end"
