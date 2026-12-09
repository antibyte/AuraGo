' cls_methods_me: methods use fields through Me, call each other with and without parentheses, return Me
Class Counter
    Public Count As Integer
    Public Label As String
    Sub Add(n As Integer)
        Count = Count + n
    End Sub
    Function Twice() As Integer
        Return Me.Count * 2
    End Function
    Function Bump() As Counter
        Add(1)
        Return Me
    End Function
    Sub Show()
        Print Label & "=" & Count & " twice=" & Twice
    End Sub
End Class
Dim c As New Counter
c.Label = "c"
c.Add(5)
c.Show()
c.Bump().Bump().Show()
Print "twice: " & c.Twice()
Dim same As Counter = c.Bump()
Print "same: " & (same Is c)
c.Show
