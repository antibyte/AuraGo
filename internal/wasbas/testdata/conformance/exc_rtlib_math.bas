' exc_rtlib_math: Sqr and Log raise error 5 in the runtime library, and the error unwinds through Finally
Dim history As String
Function Root(x As Double) As Double
    Try
        history &= "[" & x & "]"
        Return Sqr(x)
    Finally
        history &= "f"
    End Try
End Function
Function LogOk(x As Double) As Boolean
    Dim y As Double = Log(x)
    Return y < 100
End Function
Dim xs(2) As Double
xs(0) = 9
xs(1) = -4
xs(2) = 0
Dim i As Integer
Dim v As Double
Dim ok As Boolean
For i = 0 To 2
    v = -1
    Try
        v = Root(xs(i))
        ok = LogOk(xs(i))
        Print xs(i) & ": root " & v & ", log " & ok
    Catch e As RuntimeError
        Print xs(i) & ": error " & e.Number & " (" & e.Message & "), v " & v
    End Try
Next
Print history
