' cls_ctor_order: base constructor, then field initializers, then the body; MyBase calls the base method
Function Note(s As String) As Integer
    Print s
    Note = Len(s)
End Function
Class Animal
    Public Legs As Integer = Note("animal init")
    Public Name As String
    Sub New(n As String)
        Print "animal ctor " & n
        Name = n
    End Sub
    Function Describe() As String
        Return Name & " legs " & Legs
    End Function
End Class
Class Dog
    Inherits Animal
    Public Tricks As Integer = Note("dog init")
    Sub New()
        MyBase.New("rex")
        Print "dog ctor"
        Legs = 4
    End Sub
    Function Info() As String
        Return "dog: " & MyBase.Describe() & " tricks " & Tricks
    End Function
End Class
Class Puppy
    Inherits Dog
End Class
Dim d As New Dog()
Print d.Info()
Dim p As New Puppy
Print p.Describe() & " / " & p.Tricks
Dim a As Animal = p
Print a.Describe() & " " & (a Is p)
