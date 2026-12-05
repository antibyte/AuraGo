' proc_byval_default: parameters are ByVal by default, so changes stay inside the procedure
Sub Change(x As Integer, ByVal s As String)
    x = 99
    s = "changed"
    Print x; s
End Sub
Dim a As Integer = 1
Dim t As String = "orig"
Change a, t
Print a; t
