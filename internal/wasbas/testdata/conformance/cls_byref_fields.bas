' cls_byref_fields: a field as a ByRef argument; objects passed ByVal and ByRef
Class Acc
    Public Total As Integer
    Public Name As String
End Class
Sub AddTo(ByRef x As Integer, n As Integer)
    x = x + n
End Sub
Sub SetName(a As Acc, s As String)
    a.Name = s
    a = Nothing
End Sub
Sub Renew(ByRef a As Acc)
    Dim fresh As New Acc
    fresh.Name = "fresh"
    a = fresh
End Sub
Dim ac As New Acc
AddTo ac.Total, 5
AddTo ac.Total, 7
Print "total " & ac.Total
SetName ac, "kept"
Print "name " & ac.Name & " alive " & (ac IsNot Nothing)
Dim old As Acc = ac
Renew ac
Print ac.Name & " / " & old.Name & " / " & (ac Is old)
