' proc_byref_copyout: ByRef is copy-in/copy-out, so the copy-back after the call overwrites the global
Dim g As Integer = 1
Sub SetBoth(ByRef x As Integer)
    x = 10
    g = 20
    Print "inside"; x; g
End Sub
SetBoth g
Print "after"; g
