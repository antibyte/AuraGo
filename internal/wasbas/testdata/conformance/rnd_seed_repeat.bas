' rnd_seed_repeat: Randomize with the same seed repeats the sequence; another seed gives another one
Dim a(4) As Double
Dim i As Integer
Dim same As Boolean = True
Randomize 42
For i = 0 To 4
    a(i) = Rnd
Next
Randomize 42
For i = 0 To 4
    If Rnd <> a(i) Then same = False
Next
Print "same:"; same
Randomize 43
Print "differs:"; Rnd <> a(0)
