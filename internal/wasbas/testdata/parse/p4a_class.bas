' P4a declarations: interface, enum, classes, TYPE members, generics
Interface IShape
    Function Area() As Double
    ReadOnly Property Name As String
End Interface

Public Enum Kind
    Round
    Square = 5
    Other
End Enum

Public MustInherit Class Shape
    Implements IShape
    Protected Id As Integer
    Public Shared Count As Integer = 0
    Dim Tags() As String
    Const Limit = 10

    Sub New(newId As Integer)
        Id = newId
        Count += 1
    End Sub

    Public MustOverride Function Area() As Double

    Public Overridable ReadOnly Property Name As String
        Get
            Return "shape"
        End Get
    End Property

    Default Property Item(i As Integer) As String
        Get
            Return Tags(i)
        End Get
        Set(value As String)
            Tags(i) = value
        End Set
    End Property

    Property Size As Integer = 3
End Class

Class Pair(Of A, B)
    Inherits Shape
    Public First As A
    Public Second As List(Of B)
    Private Handler As Function(A, B) As Boolean
    Public Overrides Function Area() As Double
        Return 0
    End Function
End Class

Type Vec
    X As Double
    Sub New(x0 As Double)
        X = x0
    End Sub
    Operator -(a As Vec) As Vec
        Return Vec(-a.X)
    End Operator
End Type

Function Pick(Of T)(a As T, ParamArray rest() As T) As T()
    Return rest
End Function
