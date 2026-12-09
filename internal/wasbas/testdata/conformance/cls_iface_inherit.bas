' cls_iface_inherit: interface calls follow overrides and inherited implementations; two interfaces
Interface IPrice
    Function Price() As Integer
End Interface
Interface ILabel
    Function Tag() As String
End Interface
Class Item
    Implements IPrice
    Public Cost As Integer = 10
    Overridable Function Price() As Integer
        Return Cost
    End Function
End Class
Class Sale
    Inherits Item
    Overrides Function Price() As Integer
        Return MyBase.Price() - 3
    End Function
End Class
Class Gift
    Inherits Sale
    Implements ILabel
    Function Tag() As String
        Return "gift " & Price()
    End Function
End Class
Sub Bill(p As IPrice)
    Print "price " & p.Price()
End Sub
Bill New Item()
Bill New Sale()
Dim g As New Gift
g.Cost = 20
Bill g
Dim lb As ILabel = g
Print lb.Tag()
Dim ip As IPrice = g
Print "same " & (ip Is lb)
