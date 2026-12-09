' cls_null_error: a member access through Nothing raises error 91 at its statement
' expect-error: 91 @ 14
Class Box
    Public Size As Integer
    Function Twice() As Integer
        Return Size * 2
    End Function
End Class
Dim b As New Box
b.Size = 4
Print "twice " & b.Twice()
b = Nothing
Print "before"
Print b.Size
Print "after"
