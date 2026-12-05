' ctl_goto_irreducible: GoTo into the middle of a loop gives a loop with two entries (irreducible CFG)
Dim n As Integer = 0
If n = 0 Then GoTo SecondHalf
FirstHalf:
n += 1
Print "A"; n
SecondHalf:
n += 2
Print "B"; n
If n < 7 Then GoTo FirstHalf
Print "done"
