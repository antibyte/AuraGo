' gen_user_collection: a user generic class with a Default property is walked by For Each and passed to a generic function
Class Ring(Of T)
    Private slots() As T
    Private head As Integer
    Private used As Integer
    Sub New(size As Integer)
        ReDim slots(size - 1)
    End Sub
    Sub Push(x As T)
        slots((head + used) Mod (UBound(slots) + 1)) = x
        If used <= UBound(slots) Then
            used += 1
        Else
            head = (head + 1) Mod (UBound(slots) + 1)
        End If
    End Sub
    ReadOnly Property Count As Integer
        Get
            Return used
        End Get
    End Property
    Default Property Item(i As Integer) As T
        Get
            Return slots((head + i) Mod (UBound(slots) + 1))
        End Get
        Set(value As T)
            slots((head + i) Mod (UBound(slots) + 1)) = value
        End Set
    End Property
End Class
Class Note
    Public Text As String
    Sub New(t As String)
        Text = t
    End Sub
End Class
Function Joined(Of T)(r As Ring(Of T)) As String
    Dim s As String
    For Each x As T In r
        s &= "[" & x & "]"
    Next
    Return s
End Function
Dim nums As New Ring(Of Integer)(3)
Dim k As Integer
For k = 1 To 5
    nums.Push(k)
Next
Print Joined(Of Integer)(nums) & " count " & nums.Count
nums(0) = 30
nums(1) += 10
Print Joined(Of Integer)(nums) & " first " & nums(0) & " via Item " & nums.Item(2)
Dim tags As New Ring(Of String)(2)
tags.Push("w")
tags.Push("x")
tags.Push("y")
Print Joined(Of String)(tags) & " " & tags.Count & " " & tags(1)
Dim notes As New Ring(Of Note)(2)
notes.Push(New Note("a"))
notes.Push(New Note("b"))
notes.Push(New Note("c"))
Dim letters As String
For Each nt As Note In notes
    letters &= nt.Text
Next
Print "notes " & letters & " count " & notes.Count
Dim one As Note
For k = 0 To notes.Count - 1
    one = notes(k)
    one.Text = UCase(one.Text)
Next
Print "upper " & notes(0).Text & " " & notes(1).Text
