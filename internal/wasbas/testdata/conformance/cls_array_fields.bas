' cls_array_fields: ReDim, ReDim Preserve, Erase and whole-array assignment on dynamic array fields
Class Pile
    Private items() As Integer
    Private top As Integer
    Public Shared History() As String
    Sub Push(v As Integer)
        ReDim Preserve items(top)
        items(top) = v
        top += 1
        Remember "push " & v
    End Sub
    Function Pop() As Integer
        top -= 1
        Dim v As Integer = items(top)
        If top > 0 Then
            ReDim Preserve items(top - 1)
        Else
            Erase items
        End If
        Remember "pop " & v
        Return v
    End Function
    Function Size() As Integer
        Return UBound(items) + 1
    End Function
    Sub Adopt(vs() As Integer)
        items = vs
        top = UBound(vs) + 1
    End Sub
    Public Shared Sub Remember(s As String)
        Dim n As Integer = UBound(History) + 1
        ReDim Preserve History(n)
        History(n) = s
    End Sub
End Class
Dim st As New Pile
st.Push(4)
st.Push(7)
st.Push(9)
Print "size " & st.Size()
Print "pop " & st.Pop() & " " & st.Pop() & " size " & st.Size()
Print "pop " & st.Pop() & " size " & st.Size()
st.Adopt({5, 6})
Print "adopted " & st.Size() & " pop " & st.Pop()
Dim i As Integer
For i = 0 To UBound(Pile.History)
    Print i & " " & Pile.History(i)
Next
