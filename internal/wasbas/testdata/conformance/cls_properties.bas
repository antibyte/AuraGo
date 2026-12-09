' cls_properties: full, ReadOnly, auto, indexed and Default properties, read, written and compound
Class Temp
    Private mC As Integer
    Public Property Unit As String = "C"
    Public Property Celsius As Integer
        Get
            Return mC
        End Get
        Set(value As Integer)
            If value < -273 Then value = -273
            mC = value
        End Set
    End Property
    Public ReadOnly Property Fahrenheit As Integer
        Get
            Return (mC * 9) \ 5 + 32
        End Get
    End Property
End Class
Class Bag
    Private items(4) As String
    Public Default Property Item(i As Integer) As String
        Get
            Return items(i)
        End Get
        Set(value As String)
            items(i) = value
        End Set
    End Property
End Class
Dim t As New Temp
t.Celsius = 100
Print t.Celsius & t.Unit & " = " & t.Fahrenheit & "F"
t.Celsius = -500
Print "c=" & t.Celsius
t.Celsius += 10
Print "c=" & t.Celsius
t.Unit = "K"
Print "unit " & t.Unit
Dim b As New Bag
b(1) = "one"
b.Item(2) = "two"
b(1) &= "!"
Print b(1) & " " & b.Item(2) & " [" & b(3) & "]"
