' ctl_goto_irreducible_sub: an irreducible GoTo loop inside a Sub that also sleeps (resumable at L2)
Sub Walk(start As Integer)
    Dim k As Integer = start
    If k Mod 2 = 1 Then GoTo OddStep
EvenStep:
    Print "even"; k
    k += 1
    Sleep 10
OddStep:
    Print "odd"; k
    k += 1
    If k < 5 Then GoTo EvenStep
End Sub
Walk 1
Walk 2
Print Timer
