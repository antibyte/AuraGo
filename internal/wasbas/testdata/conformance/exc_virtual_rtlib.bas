' exc_virtual_rtlib: a runtime-library error inside an overriding method unwinds through the dispatcher
Class Shape
    Public Tag As String
    Overridable Function Measure() As Double
        Return 0
    End Function
End Class
Class Plate
    Inherits Shape
    Public Side As Double
    Overrides Function Measure() As Double
        Return Side * Side
    End Function
End Class
Class Disc
    Inherits Shape
    Public Radius As Double
    Overrides Function Measure() As Double
        Return 3 * Sqr(Radius)
    End Function
End Class
Function Describe(s As Shape) As String
    Dim r As String = s.Tag & ": "
    Try
        r &= s.Measure()
    Catch e As RuntimeError
        r &= "error " & e.Number
    Finally
        r &= ";"
    End Try
    Return r
End Function
Dim sq As New Plate
sq.Tag = "plate"
sq.Side = 3
Dim d1 As New Disc
d1.Tag = "disc"
d1.Radius = 4
Dim d2 As New Disc
d2.Tag = "bad disc"
d2.Radius = -1
Dim report As String = Describe(sq) & " " & Describe(d1) & " " & Describe(d2)
Print report
Print "err " & Err.Number
