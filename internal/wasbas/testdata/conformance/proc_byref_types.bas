' proc_byref_types: ByRef for Long, Double, Boolean and String parameters at once
Sub Update(ByRef pl As Long, ByRef pd As Double, ByRef pb As Boolean, ByRef ps As String)
    pl = pl * 1000000
    pd = pd / 4
    pb = Not pb
    ps = ps & "!"
End Sub
Dim l As Long = 5000
Dim d As Double = 1
Dim b As Boolean
Dim s As String = "hey"
Update l, d, b, s
Print l; d; b; s
