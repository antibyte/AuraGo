' Nested and dotted namespace declarations share a scope and support aliases.
Import DataModel.Geo As G
Namespace DataModel
    Public Const Offset = 4
    Public Function Outer(Of T)(item As T) As T
        Return item
    End Function
    Namespace Geo
        Public Class Point
            Public X As Integer
        End Class
        Public Function Value(Of T)(item As T) As T
            Return item
        End Function
        Public Sub Show(n As Integer)
            Print Outer(n) + Offset
        End Sub
    End Namespace
End Namespace
Namespace DataModel.Geo
    Public Const Count = 5
End Namespace
Dim p As New DataModel.Geo.Point
p.X = G.Value(DataModel.Geo.Count)
Print DataModel.Geo.Value(Of Integer)(p.X)
Call DataModel.Geo.Show(3)
DataModel.Geo.Show 6
