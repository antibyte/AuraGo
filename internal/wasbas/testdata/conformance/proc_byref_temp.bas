' proc_byref_temp: a non-variable ByRef argument gets a temporary and nothing is copied back
Sub Bump(ByRef x As Integer)
    x += 100
    Print x
End Sub
Dim v As Integer = 1
Bump v + 0
Print v
Bump 5
Bump v
Print v
