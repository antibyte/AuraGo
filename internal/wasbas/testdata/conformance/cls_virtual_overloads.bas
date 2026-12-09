' cls_virtual_overloads: each overload of an Overridable method dispatches on its own
Class Printer
    Overridable Function Fmt(n As Integer) As String
        Return "int " & n
    End Function
    Overridable Function Fmt(s As String) As String
        Return "str " & s
    End Function
End Class
Class Fancy
    Inherits Printer
    Overrides Function Fmt(s As String) As String
        Return "fancy " & MyBase.Fmt(s)
    End Function
End Class
Class Loud
    Inherits Fancy
    Overrides Function Fmt(n As Integer) As String
        Return "LOUD " & n
    End Function
End Class
Sub Both(p As Printer)
    Print p.Fmt(7) & " | " & p.Fmt("a")
End Sub
Both New Printer()
Both New Fancy()
Both New Loud()
Dim f As Fancy = New Loud()
Print f.Fmt(1) & " | " & f.Fmt("b")
