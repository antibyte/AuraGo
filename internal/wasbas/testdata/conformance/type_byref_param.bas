' type_byref_param: a ByRef TYPE parameter passes the struct itself
Type Counter
    n As Integer
    label As String
End Type
Sub Bump(ByRef c As Counter)
    c.n += 1
    c.label = c.label & "+"
End Sub
Dim k As Counter
k.label = "k"
Bump k
Bump k
Print k.n; " "; k.label
