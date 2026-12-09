' cls_operators: user operators on a class and a TYPE: binary, unary, comparison, mixed and compound
Class Money
    Public Cents As Integer
    Sub New(c As Integer)
        Cents = c
    End Sub
    Public Operator +(a As Money, b As Money) As Money
        Return New Money(a.Cents + b.Cents)
    End Operator
    Public Operator *(a As Money, k As Integer) As Money
        Return New Money(a.Cents * k)
    End Operator
    Public Operator -(a As Money) As Money
        Return New Money(-a.Cents)
    End Operator
    Public Operator =(a As Money, b As Money) As Boolean
        Return a.Cents = b.Cents
    End Operator
    Public Operator <>(a As Money, b As Money) As Boolean
        Return a.Cents <> b.Cents
    End Operator
    Function Show() As String
        Return "$" & Cents
    End Function
End Class
Type Vec
    X As Integer
    Y As Integer
    Sub New(ax As Integer, ay As Integer)
        X = ax
        Y = ay
    End Sub
    Operator +(a As Vec, b As Vec) As Vec
        Return Vec(a.X + b.X, a.Y + b.Y)
    End Operator
    Function Show() As String
        Return "(" & X & "," & Y & ")"
    End Function
End Type
Dim a As New Money(250)
Dim b As New Money(75)
Dim c As Money = a + b
Print c.Show()
Dim t As Money = a * 3
Print "a*3=" & t.Show()
Dim n As Money = -a
Print "-a=" & n.Show()
Print "a=b " & (a = b) & ", a<>b " & (a <> b)
Dim d As New Money(250)
Print "a=d " & (a = d) & ", a Is d " & (a Is d)
c += a
Print "c+=a " & c.Show()
Dim v As Vec = Vec(1, 2)
Dim w As Vec = Vec(10, 20)
Dim s As Vec = v + w
Print s.Show()
v += w
Print v.Show() & " " & w.Show()
