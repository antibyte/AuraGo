' gen_foreach_types: For Each copies TYPE elements into the variable and shares class elements
Type Pt
    X As Integer
    Y As Integer
End Type
Class Ball
    Public Size As Integer
    Sub Grow()
        Size += 1
    End Sub
End Class
Dim pts(2) As Pt
Dim i As Integer
For i = 0 To 2
    pts(i).X = i
    pts(i).Y = i * i
Next
For Each p In pts
    p.X = p.X + 100
    Print p.X & "," & p.Y
Next
Print "array keeps " & pts(0).X & " " & pts(2).X
Dim balls(1) As Ball
balls(0) = New Ball()
balls(1) = New Ball()
balls(1).Size = 5
For Each b In balls
    b.Grow()
Next
Print "balls " & balls(0).Size & " " & balls(1).Size
Dim q As Pt
For Each q In pts
Next
q.Y = 99
Print "last " & q.X & "," & q.Y & " source " & pts(2).Y
Dim sizes() As Long = {7, 8}
Dim total As Double
For Each sz As Double In sizes
    total = total + sz / 4
Next
Print "total " & total
