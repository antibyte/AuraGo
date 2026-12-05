' proc_globals: top-level Dim and Dim Shared variables are visible in every procedure
Dim total As Integer
Dim Shared label As String = "sum"
Sub Add(n As Integer)
    total += n
End Sub
Sub Report()
    Print label; "="; total
End Sub
Add 3
Add 4
Report
label = "total"
Report
