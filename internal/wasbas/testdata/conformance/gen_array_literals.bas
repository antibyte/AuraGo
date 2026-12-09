' gen_array_literals: {a, b} literals are 0-based and take the target's element type or the dominant one
Enum Suit
    Hearts
    Spades
End Enum
Class Badge
    Public Word As String
    Sub New(w As String)
        Word = w
    End Sub
End Class
Function Sum3(xs() As Double) As String
    Return LBound(xs) & ".." & UBound(xs) & " sum " & (xs(0) + xs(1) + xs(2))
End Function
Dim ds() As Double = {1, 2.5, 3}
Print Sum3(ds)
Print Sum3({4, 5, 6})
Dim mixed = {1, 2.5}
Print "mixed " & mixed(0) & " " & mixed(1) & " " & UBound(mixed)
Dim ws = {"x", "y", "z"}
Print ws(0) & ws(1) & ws(2)
Dim longs() As Long = {}
Print "empty " & UBound(longs)
Dim suits = {Suit.Spades, Suit.Hearts}
Print "suits " & suits(0) & " " & suits(1)
Dim badges = {New Badge("a"), New Badge("b")}
Print "badges " & badges(0).Word & badges(1).Word & " " & UBound(badges)
Dim ns() As Integer = {2, 4}
ns = {ns(1), ns(0), 8}
Print "swapped " & ns(0) & " " & ns(1) & " " & ns(2)
