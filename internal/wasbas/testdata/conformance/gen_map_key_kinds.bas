' gen_map_key_kinds: Map and Set keys of every hashable kind, with colliding hashes and a negative zero
Enum Suit
    Clubs
    Diamonds
    Hearts = 10
    Spades
End Enum
Dim byInt As New Map(Of Integer, String)
byInt(-1) = "minus "
byInt(0) = "zero "
byInt(2147483647) = "max"
Print byInt.Count & " " & byInt(-1) & byInt(0) & byInt(2147483647)
Dim byLong As New Map(Of Long, Integer)
byLong(1) = 10
byLong(4294967296) = 20
byLong(4294967297) = 30
byLong(-1) = 40
Print byLong(1) & " " & byLong(4294967296) & " " & byLong(4294967297) & " " & byLong(-1) & " " & byLong.ContainsKey(0)
Dim negz As Double = -1
negz = negz * 0
Dim byDbl As New Map(Of Double, String)
byDbl(0.5) = "half"
byDbl(negz) = "zero"
byDbl(0.1 + 0.2) = "sum"
Print byDbl.Count & " " & byDbl(0) & " " & byDbl(0.5) & " " & byDbl.ContainsKey(0.3)
byDbl(0) = "zero again"
Print byDbl.Count & " " & byDbl(negz)
Dim bySng As New Map(Of Single, Integer)
bySng(1.5) = 1
bySng(2.25) = 2
bySng(1.5) += 10
Print bySng.Count & " " & bySng(1.5) & " " & bySng(2.25)
Dim byBool As New Map(Of Boolean, String)
byBool(True) = "yes"
byBool(False) = "no"
Print byBool.Count & " " & byBool(1 > 0) & " " & byBool(1 < 0)
Dim bySuit As New Map(Of Suit, Integer)
bySuit(Suit.Hearts) = 3
bySuit(Suit.Clubs) = 1
bySuit(Suit.Spades) = 4
bySuit(Suit.Hearts) *= 2
Print bySuit.Count & " " & bySuit(Suit.Hearts) & " " & bySuit(Suit.Spades) & " " & bySuit.ContainsKey(Suit.Diamonds)
Dim seen As New Set(Of Long)
Print seen.Add(1) & " " & seen.Add(4294967296) & " " & seen.Add(1) & " " & seen.Count
Dim flags As New Set(Of Boolean)
Print flags.Add(True) & " " & flags.Add(2 = 2) & " " & flags.Add(False) & " " & flags.Count
