' rnd_range: Rnd() is always in [0, 1); Int(Rnd * 6) + 1 hits every die face in 600 throws
Dim i As Integer
Dim bad As Integer
Dim missing As Integer
Dim r As Double
Dim faces(1 To 6) As Integer
For i = 1 To 600
    r = Rnd()
    If r < 0 Or r >= 1 Then bad += 1
    faces(CInt(Int(r * 6)) + 1) += 1
Next
Print "out of range:"; bad
For i = 1 To 6
    If faces(i) = 0 Then missing += 1
Next
Print "missing faces:"; missing
Print "total:"; faces(1) + faces(2) + faces(3) + faces(4) + faces(5) + faces(6)
