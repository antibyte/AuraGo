' cls_virtual_dispatch: Overridable and Overrides pick the method of the object's class
Class Animal
    Overridable Function Noise() As String
        Return "..."
    End Function
    Overridable Function Legs() As Integer
        Return 4
    End Function
End Class
Class Dog
    Inherits Animal
    Overrides Function Noise() As String
        Return "woof"
    End Function
End Class
Class Puppy
    Inherits Dog
End Class
Class Bird
    Inherits Animal
    Overrides Function Noise() As String
        Return "tweet"
    End Function
    Overrides Function Legs() As Integer
        Return 2
    End Function
End Class
Sub Speak(tag As String, a As Animal)
    Print tag & ": " & a.Noise() & " on " & a.Legs() & " legs"
End Sub
Speak "animal", New Animal()
Speak "dog", New Dog()
Speak "puppy", New Puppy()
Speak "bird", New Bird()
Dim pup As Dog = New Puppy()
Print "dog var: " & pup.Noise() & " " & pup.Legs()
Dim pet As Animal = pup
Print "same: " & (pet Is pup) & " " & pet.Noise()
Dim b As Bird = New Bird()
Print "bird var: " & b.Noise() & " " & b.Legs()
