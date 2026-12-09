' cls_overridable_auto_property: an Overridable auto-property dispatches virtually
Class Animal
    Public Overridable Property Name As String = "animal"
End Class
Class Dog
    Inherits Animal
    Public Overrides Property Name As String
        Get
            Return "dog"
        End Get
        Set(value As String)
            Print "Dog.Set "; value
        End Set
    End Property
End Class
Class Cat
    Inherits Animal
    Public Overrides Property Name As String = "cat"
End Class
Dim d As New Dog()
Dim a As Animal = d
Print a.Name
Print d.Name
a.Name = "x"
d.Name = "y"
Print a.Name
Dim b As Animal = New Animal()
b.Name = "plain"
Print b.Name
Dim c As Animal = New Cat()
Print c.Name
c.Name = "tom"
Print c.Name
