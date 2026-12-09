' fn_overload_classes: overloads pick the most specific class or interface parameter; named and optional arguments filter the candidates
Interface ITagged
    Function Tag() As String
End Interface
Class Token
    Overridable Function Text() As String
        Return "?"
    End Function
End Class
Class Word
    Inherits Token
    Implements ITagged
    Private s As String
    Sub New(w As String)
        s = w
    End Sub
    Overrides Function Text() As String
        Return s
    End Function
    Function Tag() As String
        Return "#" & s
    End Function
End Class
Class Keyword
    Inherits Word
    Sub New(w As String)
        MyBase.New(w)
    End Sub
    Overrides Function Text() As String
        Return "kw:" & MyBase.Text()
    End Function
End Class
Class Judge
    Function Rate(t As Token, Optional bonus As Integer = 0) As Integer
        Return Len(t.Text()) + bonus
    End Function
    Function Rate(w As Word, Optional bonus As Integer = 0, Optional scale As Integer = 1) As Integer
        Return (100 + bonus) * scale + Len(w.Tag()) - 2
    End Function
End Class
Class Pairing
    Public Shape As String
    Sub New(a As Token, b As Token)
        Shape = "tt " & a.Text() & b.Text()
    End Sub
    Sub New(a As Word, b As Token)
        Shape = "wt " & a.Text() & b.Text()
    End Sub
End Class
Function Kind(t As Token) As String
    Return "token:" & t.Text()
End Function
Function Kind(w As Word) As String
    Return "word:" & w.Text()
End Function
Function Kind(g As ITagged) As String
    Return "tagged:" & g.Tag()
End Function
Dim asToken As Token = New Word("up")
Dim asTag As ITagged = New Word("go")
Print Kind(New Token())
Print Kind(New Word("hi"))
Print Kind(asToken)
Print Kind(asTag)
Print Kind(New Keyword("if"))
Dim j As New Judge()
Print j.Rate(New Token()) & " " & j.Rate(New Word("a"), 3) & " " & j.Rate(New Keyword("b"), scale:=4)
Print j.Rate(New Word("c"), bonus:=9) & " " & j.Rate(t:=New Word("d"))
Dim p1 As New Pairing(New Word("a"), New Word("b"))
Dim p2 As New Pairing(New Token(), New Word("z"))
Dim p3 As New Pairing(New Keyword("k"), New Token())
Print p1.Shape & " " & p2.Shape & " " & p3.Shape
