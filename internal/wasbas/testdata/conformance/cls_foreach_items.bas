' cls_foreach_items: For Each walks a class through its Count property and Default Item, reading Count once
Class Shelf
    Private names() As String
    Private used As Integer
    Sub Put(s As String)
        ReDim Preserve names(used)
        names(used) = s
        used += 1
    End Sub
    Public ReadOnly Property Count As Integer
        Get
            Print "(count " & used & ")"
            Return used
        End Get
    End Property
    Public Default Property Item(i As Integer) As String
        Get
            Return "<" & names(i) & ">"
        End Get
    End Property
End Class
Function MakeShelf() As Shelf
    Print "make"
    Dim sh As New Shelf
    sh.Put("pen")
    sh.Put("ink")
    Return sh
End Function
Dim shelf1 As Shelf = MakeShelf()
shelf1.Put("cap")
For Each entry In shelf1
    Print entry
    If entry = "<ink>" Then shelf1.Put("late")
Next
Dim n As Integer
For Each entry As String In MakeShelf()
    n += 1
Next
Print "walked " & n
Print shelf1(3) & " " & shelf1.Count
Dim bare As New Shelf
For Each entry In bare
    Print "never"
Next
Print "done"
