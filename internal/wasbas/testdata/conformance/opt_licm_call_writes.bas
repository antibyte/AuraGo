' opt_licm_call_writes: a loop reads a module variable and a field that the Subs it calls change, and sees every new value
Class Counter
    Public Hits As Integer
End Class
Dim stepSize As Integer = 1
Dim total As Integer = 0
Dim seen As Integer = 0
Dim k As Integer
Dim ctr As New Counter
Sub Grow()
    stepSize = stepSize * 2
End Sub
Sub Bump(c As Counter)
    c.Hits = c.Hits + 1
End Sub
For k = 1 To 5
    total = total + stepSize
    seen = seen + ctr.Hits
    Grow
    Bump ctr
Next
Print total; stepSize
Print seen; ctr.Hits
