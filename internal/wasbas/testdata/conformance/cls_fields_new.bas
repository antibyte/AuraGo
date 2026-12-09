' cls_fields_new: New gives default fields; object variables share one object
Class Point
    Public X As Integer
    Public Y As Integer
    Public Name As String
    Public Visible As Boolean
End Class
Dim a As Point = New Point()
Dim b As New Point
Print "a: " & a.X & "," & a.Y & " [" & a.Name & "] " & a.Visible
a.X = 3
a.Y = 4
a.Name = "A"
a.Visible = True
b.X = 10
b.Name = "B"
Print "a: " & a.X & "," & a.Y & " " & a.Name & " " & a.Visible
Print "b: " & b.X & "," & b.Y & " " & b.Name & " " & b.Visible
Dim c As Point = a
c.X = 99
c.Name = c.Name & "+"
Print "a after c: " & a.X & " " & a.Name
Print "a Is c: " & (a Is c) & ", a Is b: " & (a Is b)
a = b
Print "a now " & a.Name & ", c still " & c.Name
