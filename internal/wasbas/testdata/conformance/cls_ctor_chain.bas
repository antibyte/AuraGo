' cls_ctor_chain: constructors run MyBase.New, then field initializers, then the body; a virtual call from a base constructor sees unset fields
Class Vehicle
    Protected trail As String
    Public Wheels As Integer = 4
    Sub New(tag As String)
        trail = "V(" & tag & ")"
        trail &= " sees " & Describe()
    End Sub
    Overridable Function Describe() As String
        Return "vehicle/" & Wheels
    End Function
    Protected Sub Note(s As String)
        trail &= " " & s
    End Sub
    Function History() As String
        Return trail
    End Function
End Class
Class Truck
    Inherits Vehicle
    Public Cargo As Integer = 10
    Sub New(tag As String, kg As Integer)
        MyBase.New(tag & "!")
        Cargo += kg
        Note("T" & Cargo)
    End Sub
    Overrides Function Describe() As String
        Return "truck/" & Cargo & " " & MyBase.Describe()
    End Function
End Class
Class Tanker
    Inherits Truck
    Public Fluid As String = "water"
    Sub New(kg As Integer)
        MyBase.New("tank", kg * 2)
        Note("K" & Fluid)
        Wheels = 18
    End Sub
    Overrides Function Describe() As String
        Return "tanker(" & Fluid & ") " & MyBase.Describe()
    End Function
End Class
Dim fleet(2) As Vehicle
fleet(0) = New Vehicle("a")
fleet(1) = New Truck("b", 5)
fleet(2) = New Tanker(3)
For Each v As Vehicle In fleet
    Print v.History()
    Print "  now " & v.Describe() & " wheels " & v.Wheels
Next
