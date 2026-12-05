' type_swap: swapping two TYPE values through a temporary
Type Card
    rank As Integer
    suit As String
End Type
Dim a As Card
Dim b As Card
Dim t As Card
a.rank = 12: a.suit = "hearts"
b.rank = 1: b.suit = "spades"
t = a
a = b
b = t
Print a.rank; " "; a.suit
Print b.rank; " "; b.suit
