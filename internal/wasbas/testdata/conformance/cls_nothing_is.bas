' cls_nothing_is: object variables start as Nothing; Is and IsNot compare references
Class Node
    Public Value As Integer
    Public NextNode As Node
End Class
Dim head As Node
Print "empty: " & (head Is Nothing)
Dim i As Integer
For i = 1 To 3
    Dim n As New Node
    n.Value = i * 10
    n.NextNode = head
    head = n
Next
Dim p As Node = head
Dim total As Integer
Do While p IsNot Nothing
    total = total + p.Value
    Print "v" & p.Value
    p = p.NextNode
Loop
Print "total " & total
head.NextNode = Nothing
Print "cut: " & (head.NextNode Is Nothing) & " " & (head IsNot Nothing)
Dim q As Node = head
Print "same: " & (q Is head)
q = Nothing
Print "q: " & (q Is Nothing) & ", head kept " & head.Value
