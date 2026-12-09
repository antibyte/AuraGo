' cls_virtual_props: Overridable properties dispatch Get and Set; a compound assignment uses both
Class Gauge
    Protected mV As Integer
    Public Overridable Property Level As Integer
        Get
            Return mV
        End Get
        Set(value As Integer)
            mV = value
        End Set
    End Property
    Public Overridable ReadOnly Property Unit As String
        Get
            Return "pt"
        End Get
    End Property
End Class
Class Capped
    Inherits Gauge
    Public Overrides Property Level As Integer
        Get
            Return mV
        End Get
        Set(value As Integer)
            If value > 10 Then value = 10
            mV = value
        End Set
    End Property
    Public Overrides ReadOnly Property Unit As String
        Get
            Return "max10"
        End Get
    End Property
End Class
Sub Fill(g As Gauge, n As Integer)
    g.Level = n
    g.Level += 3
    Print g.Level & " " & g.Unit
End Sub
Fill New Gauge(), 9
Fill New Capped(), 9
Fill New Capped(), 2
Dim c As New Capped
c.Level = 50
Print "direct " & c.Level & " " & c.Unit
