' cls_ctor_overloads: overloaded constructors and an Optional parameter pick the right Sub New
Class Panel
    Public W As Integer
    Public H As Integer
    Public Kind As String = "rect"
    Sub New()
        W = 1
        H = 1
    End Sub
    Sub New(side As Integer)
        W = side
        H = side
        Kind = "square"
    End Sub
    Sub New(w0 As Integer, h0 As Integer, Optional k As String = "custom")
        W = w0
        H = h0
        Kind = k
    End Sub
    Function Area() As Integer
        Return W * H
    End Function
    Function Describe() As String
        Return Kind & " " & W & "x" & H & "=" & Area()
    End Function
End Class
Dim p1 As New Panel
Dim p2 As New Panel(4)
Dim p3 As New Panel(2, 5)
Dim p4 As Panel = New Panel(3, 7, "tall")
Print p1.Describe()
Print p2.Describe()
Print p3.Describe()
Print p4.Describe()
