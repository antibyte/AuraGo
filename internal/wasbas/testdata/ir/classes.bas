Interface INamed
    Function Name() As String
End Interface
Class Animal
    Implements INamed
    Public Legs As Integer
    Overridable Function Noise() As String
        Return "..."
    End Function
    Function Name() As String
        Return "animal"
    End Function
End Class
Class Dog
    Inherits Animal
    Overrides Function Noise() As String
        Return "woof"
    End Function
End Class
Class Cat
    Inherits Animal
    Overrides Function Noise() As String
        Return "meow"
    End Function
End Class
Dim a As Animal = New Dog()
Dim n As INamed = a
Print a.Noise() & " " & n.Name()
If TypeOf a Is Dog Then Print "dog"
If TypeOf a Is INamed Then Print "named"
Dim c As Cat = TryCast(a, Cat)
Print "cat " & (c Is Nothing)
Dim d As Dog = DirectCast(a, Dog)
d.Legs = 4
Print d.Noise() & " " & a.Legs
