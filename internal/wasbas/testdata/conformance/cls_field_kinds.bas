' cls_field_kinds: TYPE, fixed array, dynamic array, object and As New fields and their defaults
Type Pt
    X As Integer
    Y As Integer
End Type
Class Owner
    Public Tag As String = "own"
End Class
Class Shape
    Public Pos As Pt
    Public Corners(3) As Integer
    Public Extra() As Integer
    Public Parent As Owner
    Public Mine As New Owner
    Function SumCorners() As Integer
        Dim i As Integer
        For i = 0 To 3
            SumCorners = SumCorners + Corners(i)
        Next
    End Function
End Class
Dim s As New Shape
Print "pos " & s.Pos.X & "," & s.Pos.Y & " corners " & UBound(s.Corners) & " extra " & UBound(s.Extra)
Print "parent " & (s.Parent Is Nothing) & " mine " & s.Mine.Tag
s.Pos.X = 7
s.Corners(2) = 9
s.Corners(3) = 1
s.Mine.Tag = "changed"
Print "pos " & s.Pos.X & " sum " & s.SumCorners() & " tag " & s.Mine.Tag
Dim t As New Shape
Print "fresh " & t.Pos.X & " " & t.Corners(2) & " " & UBound(t.Extra) & " " & t.Mine.Tag
Dim p As Pt = s.Pos
p.Y = 5
Print "copy " & s.Pos.Y & " " & p.Y
s.Parent = t.Mine
Print "parent " & s.Parent.Tag & " " & (s.Parent Is t.Mine)
