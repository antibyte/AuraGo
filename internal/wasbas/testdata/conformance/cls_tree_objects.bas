' cls_tree_objects: a NotInheritable tree class with a Shared factory, a ReadOnly key, Nothing links and methods that return Me
NotInheritable Class TreeNode
    Public ReadOnly Key As Integer
    Public Lo As TreeNode
    Public Hi As TreeNode
    Public Shared Made As Integer
    Sub New(k As Integer)
        Key = k
        Made += 1
    End Sub
    Public Shared Function Grow(keys() As Integer) As TreeNode
        Dim root As New TreeNode(keys(0))
        Dim i As Integer
        For i = 1 To UBound(keys)
            root.Insert(keys(i))
        Next
        Return root
    End Function
    Sub Insert(k As Integer)
        If k = Key Then Return
        If k < Key Then
            If Lo Is Nothing Then Lo = New TreeNode(k) Else Lo.Insert(k)
        Else
            If Hi Is Nothing Then Hi = New TreeNode(k) Else Hi.Insert(k)
        End If
    End Sub
    Function Walk() As String
        Dim s As String
        If Lo IsNot Nothing Then s = Lo.Walk()
        s &= " " & Key
        If Hi IsNot Nothing Then s &= Hi.Walk()
        Return s
    End Function
    Function Depth() As Integer
        Dim a As Integer
        Dim b As Integer
        If Lo IsNot Nothing Then a = Lo.Depth()
        If Hi IsNot Nothing Then b = Hi.Depth()
        Return 1 + Max(a, b)
    End Function
    Function Find(k As Integer) As TreeNode
        If k = Key Then Return Me
        If k < Key Then
            If Lo Is Nothing Then Return Nothing
            Return Lo.Find(k)
        End If
        If Hi Is Nothing Then Return Nothing
        Return Hi.Find(k)
    End Function
End Class
Class Builder
    Private parts As String
    Private n As Integer
    Function Add(p As String) As Builder
        If n > 0 Then parts &= "+"
        parts &= p
        n += 1
        Return Me
    End Function
    Function Done() As String
        Return parts & " (" & n & ")"
    End Function
End Class
Dim ks() As Integer = {50, 30, 70, 20, 40, 60, 80, 30, 65}
Dim tree As TreeNode = TreeNode.Grow(ks)
Print "keys" & tree.Walk()
Print "depth " & tree.Depth() & " made " & TreeNode.Made
Dim hit As TreeNode = tree.Find(60)
Print "find 60: " & hit.Key & " hi " & hit.Hi.Key & " lo " & (hit.Lo Is Nothing)
Print "missing " & (tree.Find(45) Is Nothing) & " root " & (tree.Find(50) Is tree)
Dim extra As New TreeNode(5)
Print extra.Key & " " & extra.Depth() & " made " & hit.Made
Dim bld As New Builder()
Print bld.Add("a").Add("b").Add("c").Done() & " " & (bld.Add("d") Is bld)
