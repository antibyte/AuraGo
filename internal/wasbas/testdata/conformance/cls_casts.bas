' cls_casts: DirectCast, TryCast and CType between classes and interfaces; Nothing stays Nothing
Interface IShow
    Function Show() As String
End Interface
Class Node
    Public Id As Integer
End Class
Class Leaf
    Inherits Node
    Implements IShow
    Function Show() As String
        Return "leaf " & Id
    End Function
End Class
Class Branch
    Inherits Node
End Class
Dim n As Node = New Leaf()
n.Id = 7
Dim lf As Leaf = DirectCast(n, Leaf)
Print "direct: " & lf.Show()
Dim br As Branch = TryCast(n, Branch)
Print "try branch: " & (br Is Nothing)
Dim s As IShow = TryCast(n, IShow)
Print "try ishow: " & s.Show()
Dim back As Node = CType(s, Node)
Print "ctype back: " & back.Id & " " & (back Is n)
Dim nobody As Node = Nothing
Print "nothing: " & (DirectCast(nobody, Leaf) Is Nothing) & " " & (TryCast(nobody, IShow) Is Nothing)
n = New Branch()
Print "branch as ishow: " & (TryCast(n, IShow) Is Nothing)
Print "up: " & DirectCast(lf, Node).Id
