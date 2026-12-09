' gen_pair_nested: two type parameters, a generic class that refers to itself and generic classes inside generic classes
Class Pair(Of A, B)
    Public First As A
    Public Second As B
    Sub New(x As A, y As B)
        First = x
        Second = y
    End Sub
    Function Flip() As Pair(Of B, A)
        Return New Pair(Of B, A)(Second, First)
    End Function
    Function Text() As String
        Return "(" & First & ", " & Second & ")"
    End Function
End Class
Class Chain(Of T)
    Public Head As T
    Public Rest As Chain(Of T)
    Sub New(h As T, r As Chain(Of T))
        Head = h
        Rest = r
    End Sub
    Function Size() As Integer
        If Rest Is Nothing Then Return 1
        Return 1 + Rest.Size()
    End Function
End Class
Class Twin(Of T)
    Public Both As Pair(Of T, T)
    Sub New(v As T)
        Both = New Pair(Of T, T)(v, v)
    End Sub
End Class
Dim p As New Pair(Of Integer, String)(1, "one")
Dim f As Pair(Of String, Integer) = p.Flip()
Print p.Text() & " " & f.Text() & " " & f.Flip().Flip().Text()
Dim tw As New Twin(Of Double)(1.25)
tw.Both.Second *= 4
Print tw.Both.Text()
Dim c As Chain(Of String) = Nothing
Dim w As Integer
For w = 1 To 4
    c = New Chain(Of String)("w" & w, c)
Next
Print c.Head & " " & c.Rest.Head & " size " & c.Size()
Dim cc As New Chain(Of Chain(Of String))(c, Nothing)
Print cc.Head.Rest.Rest.Head & " " & cc.Size() & " " & cc.Head.Size()
Dim ps(2) As Pair(Of Integer, Integer)
Dim i As Integer
For i = 0 To 2
    ps(i) = New Pair(Of Integer, Integer)(i, i * i)
Next
For Each e As Pair(Of Integer, Integer) In ps
    Print e.Text();
Next
Print
