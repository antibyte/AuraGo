' P4a classes: inheritance, overriding, interfaces, enums and modifiers
Interface IShape
    Function Area() As Double
    ReadOnly Property Title As String
End Interface
Type Pt
    X As Integer
End Type
NotInheritable Class Sealed
End Class
MustInherit Class Shape
    MustOverride Function Area() As Double
    Overridable Sub Render()
    End Sub
    Sub Shift(dx As Integer)
    End Sub
End Class
Class Self
    Inherits Self ' expect: WB2201 @19:14
End Class
Class FromType
    Inherits Pt ' expect: WB2202 @22:14
End Class
Class FromClass
    Implements Sealed ' expect: WB2203 @25:16
End Class
Class Child
    Inherits Sealed ' expect: WB2204 @28:14
End Class
Class Square ' expect: WB2206 @30:7
    Inherits Shape
End Class
Class Disc ' expect: WB2206 @33:7
    Implements IShape
    Function Area() As Double
        Return 3.14
    End Function
End Class
Class Bad
    Inherits Shape
    Overrides Function Area() As Double
        Return 1
    End Function
    Overrides Sub Shift(dx As Integer) ' expect: WB2207 @44:19
    End Sub
    Sub Render() ' expect: WB2208 @46:9
    End Sub
End Class
Type Vec
    X As Double
    Overridable Function Len2() As Double ' expect: WB2214 @51:26
        Return 0
    End Function
End Type
Class Ctor
    Shared Sub New() ' expect: WB2214 @56:16
    End Sub
End Class
Enum Hue
    Red
    Green = "g" ' expect: WB2215 @61:5
    Blue = 2.5 ' expect: WB2215 @62:5
End Enum
Class Props
    Property Size As Integer ' expect: WB2216 @65:14
        Set(value As Integer)
        End Set
    End Property
End Class
MustInherit Class AbsBase
    Public MustOverride Function F() As Integer
    Public MustOverride Property Q As Integer
End Class
Class AbsDerived
    Inherits AbsBase
    Public Overrides Function F() As Integer
        Return MyBase.F() + 1 ' expect: WB2221 @77:23
    End Function
    Public Overrides Property Q As Integer
        Get
            Return MyBase.Q ' expect: WB2221 @81:27
        End Get
        Set(value As Integer)
        End Set
    End Property
End Class
Class RwBase
    Public Overridable Property P As Integer
        Get
            Return 1
        End Get
        Set(value As Integer)
        End Set
    End Property
End Class
Class RoDerived
    Inherits RwBase
    Public Overrides ReadOnly Property P As Integer ' expect: WB2207 @98:40
        Get
            Return 3
        End Get
    End Property
End Class
