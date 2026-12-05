' proc_byref_basic: ByRef copies the final parameter value back into the variable
Sub Inc(ByRef x As Integer)
    x += 1
End Sub
Sub Swap(ByRef a As String, ByRef b As String)
    Dim t As String = a
    a = b
    b = t
End Sub
Dim n As Integer = 5
Dim p As String = "left"
Dim q As String = "right"
Inc n
Inc n
Print n
Swap p, q
Print p; " "; q
