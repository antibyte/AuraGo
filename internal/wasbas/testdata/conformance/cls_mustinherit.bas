' cls_mustinherit: MustOverride members run the derived code; a lone subclass is called directly
MustInherit Class Shape
    Public Label As String
    MustOverride Function Area() As Integer
    MustOverride Function Corners() As Integer
    Function Info() As String
        Return Label & " area " & Area() & " corners " & Corners()
    End Function
End Class
Class Square
    Inherits Shape
    Public Side As Integer
    Overrides Function Area() As Integer
        Return Side * Side
    End Function
    Overrides Function Corners() As Integer
        Return 4
    End Function
End Class
Class Tri
    Inherits Shape
    Public W As Integer
    Public H As Integer
    Overrides Function Area() As Integer
        Return W * H \ 2
    End Function
    Overrides Function Corners() As Integer
        Return 3
    End Function
End Class
MustInherit Class Token
    MustOverride Function Text() As String
End Class
Class Word
    Inherits Token
    Public Chars As String
    Overrides Function Text() As String
        Return "<" & Chars & ">"
    End Function
End Class
Dim sq As New Square
sq.Label = "sq"
sq.Side = 5
Dim tr As New Tri
tr.Label = "tri"
tr.W = 6
tr.H = 3
Dim s As Shape = sq
Print s.Info()
s = tr
Print s.Info()
Print "area sum " & (sq.Area() + tr.Area())
Dim wd As New Word
wd.Chars = "hi"
Dim tk As Token = wd
Print tk.Text()
