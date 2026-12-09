' P4a calls: overloads, named arguments, ParamArray, Is and casts
Sub Show(a As Integer, b As Double)
End Sub
Sub Show(a As Double, b As Integer)
End Sub
Sub Show(a As Double, b As Integer) ' expect: WB2125 @6:5
End Sub
Sub Total(ParamArray xs() As Integer, last As Integer) ' expect: WB2128 @8:22
End Sub
Function Pick(x As Integer, Optional y As Integer = 2) As Integer
    Return x + y
End Function
Show 1, 2 ' expect: WB2124 @13:1
Print Pick(1, z:=3) ' expect: WB2126 @14:15
Print Pick(1, x:=3) ' expect: WB2127 @15:15
Class Node
End Class
Class Leaf
    Inherits Node
End Class
Dim n As Node = New Leaf()
Dim i As Integer = 3
Print n Is Nothing
Print i Is Nothing ' expect: WB2131 @24:9
Dim f As Leaf = DirectCast(n, Leaf)
Dim s As String = CType(n, String) ' expect: WB2132 @26:25
