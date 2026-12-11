' opt_sra_escape: TYPE values that escape (a ByRef array element, a global used in a Sub, a Function result) keep their fields
Type Tally
    v As Integer
    s As String
End Type
Dim grid(2) As Tally
Dim stash As Tally
Sub Bump(ByRef c As Tally, d As Integer)
    c.v += d
    c.s &= "+"
End Sub
Sub Touch()
    stash.v += 100
End Sub
Function MakeTally(v As Integer) As Tally
    Dim r As Tally
    r.v = v
    r.s = "m"
    Return r
End Function
Dim i As Integer
For i = 0 To 2
    grid(i).s = "g"
    Bump grid(i), i + 1
Next
Bump grid(1), 10
Dim mine As Tally
mine = MakeTally(5)
mine.v += 1
grid(2) = mine
mine.s = "x"
Touch
Touch
stash.s = "sh"
Dim nine As Tally = MakeTally(9)
Print grid(0).v; grid(1).v; grid(2).v
Print grid(0).s; " "; grid(1).s; " "; grid(2).s
Print stash.v; " "; stash.s
Print nine.v; " "; nine.s; " "; mine.s
