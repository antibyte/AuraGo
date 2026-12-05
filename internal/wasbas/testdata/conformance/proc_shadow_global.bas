' proc_shadow_global: a local may shadow a global of the same name
Dim x As Integer = 1
Sub Local1()
    Dim x As Integer = 50
    x += 1
    Print "local"; x
End Sub
Local1
Print "global"; x
