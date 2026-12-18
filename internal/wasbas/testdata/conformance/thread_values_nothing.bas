' thread_values_nothing: Nothing, class arrays with a shared element, a class result and a class instance in the global snapshot
Class Animal
    Public Name As String
    Public Legs As Integer
    Overridable Function Say() As String
        Return Name & " makes a sound"
    End Function
End Class
Class Dog
    Inherits Animal
    Public Tricks As Integer
    Overrides Function Say() As String
        Return Name & " barks " & Tricks
    End Function
End Class
Dim gObj As New Dog()
Function Animals(a() As Animal) As Animal()
    Return a
End Function
Function EchoAnimal(a As Animal) As Animal
    Return a
End Function
Function IsNone(a As Animal) As Boolean
    Return a Is Nothing
End Function
Function Make(n As String) As Animal
    Dim d As New Dog()
    d.Name = n
    d.Legs = 4
    d.Tricks = 2
    Return d
End Function
Function ReadObj() As String
    Return gObj.Say() & " " & gObj.Legs
End Function
Dim d1 As New Dog()
d1.Name = "Rex"
d1.Tricks = 3
Dim zs(2) As Animal
zs(0) = d1
zs(1) = d1
Dim t12 = Thread Animals(zs)
Dim ra() As Animal = t12.Result
Print "objects " & ra(0).Say() & " " & (ra(0) Is ra(1)) & " " & (ra(2) Is Nothing) & " " & (ra(0) Is d1)
Dim none As Animal
Dim t16 = Thread EchoAnimal(none)
Dim t17 = Thread IsNone(none)
Dim t18 = Thread IsNone(d1)
Print "nothing " & (t16.Result Is Nothing) & " " & t17.Result & " " & t18.Result
Dim t28 = Thread Make("Fido")
Dim mk As Animal = t28.Result
Print "made " & mk.Say() & " " & mk.Legs
gObj.Name = "Globe"
gObj.Tricks = 1
gObj.Legs = 3
Dim t29 = Thread ReadObj()
gObj.Name = "Late"
Print t29.Result & " main " & gObj.Name
