' Generic slots follow concrete receivers, interface inheritance and MyBase.
Interface IMapper
    Function Tag(Of T)(value As T) As String
End Interface
Interface IMore
    Inherits IMapper
End Interface
MustInherit Class Source
    MustOverride Function Tag(Of T)(value As T) As String
End Class
Class BaseMapper
    Inherits Source
    Implements IMore
    Overrides Function Tag(Of A)(value As A) As String
        Return "base"
    End Function
    Overridable Function Echo(Of T)(value As T) As T
        Return value
    End Function
End Class
Class DerivedMapper
    Inherits BaseMapper
    Overrides Function Tag(Of B)(value As B) As String
        Return MyBase.Tag(value) & "+derived"
    End Function
    Overrides Function Echo(Of V)(value As V) As V
        Print "echo"
        Return value
    End Function
End Class
Dim a As Source = New BaseMapper()
Print a.Tag(1)
a = New DerivedMapper()
Print a.Tag(Of Integer)(2)
Print a.Tag("text")
Dim b As BaseMapper = New DerivedMapper()
Print b.Echo(17)
Print b.Echo(Of String)("hello")
Dim c As IMore = b
Print c.Tag("text")
Dim d As IMapper = New BaseMapper()
Print d.Tag(Of Double)(1.5)

Class Container(Of X)
    Overridable Function First(Of T)(value As X, fallback As T) As X
        Return value
    End Function
End Class
Class Extended(Of A)
    Inherits Container(Of A)
    Overrides Function First(Of B)(value As A, fallback As B) As A
        Print "extended"
        Return value
    End Function
End Class
Dim box As Container(Of String) = New Container(Of String)()
Print box.First(Of Integer)("plain", 1)
box = New Extended(Of String)()
Print box.First(Of Integer)("specialized", 2)
