' cls_foreach_fields: For Each over a class with a Count field evaluates In once and reads Count once
Class Steps
    Public Count As Integer
    Public First As Integer
    Public Stride As Integer
    Sub New(n As Integer, f As Integer, s As Integer)
        Print "steps " & n
        Count = n
        First = f
        Stride = s
    End Sub
    Public Default Property Item(i As Integer) As Integer
        Get
            Return First + i * Stride
        End Get
    End Property
End Class
Dim walk As New Steps(4, 10, 5)
Dim txt As String
For Each v In walk
    txt = txt & " " & v
    walk.Count = 0
Next
Print "walk:" & txt & " count now " & walk.Count
txt = ""
For Each v In New Steps(6, 1, 1)
    If v = 2 Then Continue For
    If v = 5 Then Exit For
    txt = txt & " " & v
Next
Print "skip:" & txt
Dim total As Double
For Each v As Double In New Steps(3, 1, 2)
    total = total + v / 2
Next
Print "total " & total
Dim outer As New Steps(2, 1, 1)
txt = ""
For Each a In outer
    For Each b In outer
        txt = txt & " " & a & b
    Next
Next
Print "pairs:" & txt
