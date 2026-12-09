' fn_call_mix: named arguments and ParamArray on methods and constructors; a fixed overload beats a ParamArray
Class Poly
    Private pts() As Integer
    Public Title As String
    Sub New(caption As String, ParamArray coords() As Integer)
        Title = caption
        pts = coords
    End Sub
    Function Size(Optional factor As Integer = 1, Optional offset As Integer = 0) As Integer
        Return (UBound(pts) + 1) * factor + offset
    End Function
    Sub AddAll(ParamArray more() As Integer)
        Dim n As Integer = UBound(pts) + 1
        Dim i As Integer
        ReDim Preserve pts(n + UBound(more))
        For i = 0 To UBound(more)
            pts(n + i) = more(i)
        Next
    End Sub
    Function Listing() As String
        Dim s As String = Title & ":"
        Dim i As Integer
        For i = 0 To UBound(pts)
            s = s & " " & pts(i)
        Next
        Return s
    End Function
End Class
Function Pick(a As Integer) As String
    Return "one " & a
End Function
Function Pick(ParamArray xs() As Integer) As String
    Return "many " & (UBound(xs) + 1)
End Function
Dim p As New Poly("tri", 1, 2, 3)
Print p.Listing()
p.AddAll(4, 5)
Print p.Listing()
p.AddAll()
Print p.Size() & " " & p.Size(offset:=10) & " " & p.Size(factor:=2, offset:=1)
Dim q As Poly = New Poly(caption:="empty")
Print q.Listing() & " " & q.Size(3)
Print Pick(7) & ", " & Pick(7, 8) & ", " & Pick()
