' thread_values_objects: inherited fields, a subclass behind a base field, shared objects, cycles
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
Class Kennel
    Public Owner As Animal
    Public Pet As Animal
End Class
Class Pair
    Public First As Animal
    Public Second As Animal
End Class
Class Ring
    Public Id As Integer
    Public Other As Ring
End Class
Function Speak(k As Kennel) As String
    Return k.Owner.Say() & " / " & k.Pet.Say()
End Function
Function Visit(k As Kennel) As Kennel
    k.Pet.Name = k.Pet.Name & "!"
    Return k
End Function
Function SameInside(p As Pair) As Boolean
    Return p.First Is p.Second
End Function
Function Back(p As Pair) As Pair
    Return p
End Function
Function Spin(r As Ring) As Ring
    r.Other.Id += 100
    Return r
End Function
Dim d1 As New Dog()
d1.Name = "Rex"
d1.Legs = 4
d1.Tricks = 3
Dim kn As New Kennel()
kn.Owner = New Animal()
kn.Owner.Name = "Ann"
kn.Pet = d1
Dim t19 = Thread Speak(kn)
Print t19.Result
Dim t20 = Thread Visit(kn)
Dim kr As Kennel = t20.Result
Print kr.Owner.Say() & " / " & kr.Pet.Say() & " legs " & kr.Pet.Legs & " orig " & kn.Pet.Name
Dim pr As New Pair()
pr.First = d1
pr.Second = d1
Dim t21 = Thread SameInside(pr)
Dim t22 = Thread Back(pr)
Dim pb As Pair = t22.Result
Print "shared " & t21.Result & " " & (pb.First Is pb.Second) & " " & (pb.First Is d1)
Dim pr2 As New Pair()
pr2.First = d1
pr2.Second = New Dog()
pr2.Second.Name = d1.Name
Dim t23 = Thread SameInside(pr2)
Print "separate " & t23.Result
Dim ra1 As New Ring()
Dim ra2 As New Ring()
ra1.Id = 1
ra2.Id = 2
ra1.Other = ra2
ra2.Other = ra1
Dim t24 = Thread Spin(ra1)
Dim rr As Ring = t24.Result
Print "cycle " & rr.Id & " " & rr.Other.Id & " " & (rr.Other.Other Is rr) & " orig " & ra2.Id
