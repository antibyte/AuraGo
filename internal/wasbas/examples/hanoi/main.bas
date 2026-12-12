' Towers of Hanoi
' ----------------------------------------------------------------------------
' Shows: recursion, 2D arrays, string building and text animation with
' Locate, Color and Sleep.
'
' Move the tower of discs from peg A to peg C. Only one disc moves at a time,
' and a disc never lies on a smaller one. The recursive idea: to move n discs
' from A to C, move the top n - 1 discs out of the way to B, move the largest
' disc to C, then move the n - 1 discs from B on top of it. That takes
' 2^n - 1 moves, the minimum. Every move is animated: the disc rises above
' the pegs, slides across and drops.

Const DISCS = 6
Const BASEROW = 12
Const LIFTROW = 4
Const HALF = 6
Const DELAY = 15

Dim pegCol(1 To 3) As Integer
Dim stack(1 To 3, 1 To DISCS) As Integer
Dim height(1 To 3) As Integer
Dim moves As Integer = 0
Dim totalMoves As Integer = CInt(2 ^ DISCS) - 1
Dim pitches() As Integer = {79, 76, 72, 69, 67, 60}

' DiscInk gives every disc size its own colour.
Function DiscInk(size As Integer) As Integer
    Select Case size
        Case 1
            DiscInk = 12
        Case 2
            DiscInk = 14
        Case 3
            DiscInk = 10
        Case 4
            DiscInk = 11
        Case 5
            DiscInk = 9
        Case Else
            DiscInk = 13
    End Select
End Function

' DrawDisc draws a disc of the given size centred on column centre.
Sub DrawDisc(size As Integer, row As Integer, centre As Integer)
    Locate row, centre - size
    Color DiscInk(size)
    Print Chr(&H255E); String(2 * size - 1, &H2550); Chr(&H2561);
End Sub

' EraseAt clears the space of the widest disc. On the pegs it redraws the rod.
Sub EraseAt(row As Integer, centre As Integer)
    Locate row, centre - HALF
    If row > LIFTROW Then
        Color 8
        Print Space(HALF); Chr(&H2551); Space(HALF);
    Else
        Print Space(2 * HALF + 1);
    End If
End Sub

' ShowMove writes the move counter and the progress bar.
Sub ShowMove(size As Integer, fromPeg As Integer, toPeg As Integer)
    Locate BASEROW + 3, 20
    Color 15
    Print "Move " & Right(" " & Str(moves), 2) & " of " & totalMoves & ":  disc " & size & " from " & Mid("ABC", fromPeg, 1) & " to " & Mid("ABC", toPeg, 1);
    Locate BASEROW + 5, 9
    Color 10
    Print String(moves, &H2501);
    Color 8
    Print String(totalMoves - moves, &H2500);
End Sub

' MoveDisc takes the top disc of fromPeg, lifts it above the pegs, slides it
' across and drops it onto toPeg.
Sub MoveDisc(fromPeg As Integer, toPeg As Integer)
    Dim size As Integer = stack(fromPeg, height(fromPeg))
    Dim row As Integer = BASEROW - height(fromPeg) + 1
    Dim x As Integer = pegCol(fromPeg)
    Dim stepX As Integer = 5
    Dim landing As Integer
    height(fromPeg) -= 1
    moves += 1
    ShowMove size, fromPeg, toPeg
    Do While row > LIFTROW
        EraseAt row, x
        row -= 1
        DrawDisc size, row, x
        Sleep DELAY
    Loop
    If pegCol(toPeg) < x Then stepX = -5
    Do While x <> pegCol(toPeg)
        EraseAt row, x
        x += stepX
        DrawDisc size, row, x
        Sleep DELAY
    Loop
    landing = BASEROW - height(toPeg)
    Do While row < landing
        EraseAt row, x
        row += 1
        DrawDisc size, row, x
        Sleep DELAY
    Loop
    height(toPeg) += 1
    stack(toPeg, height(toPeg)) = size
    ' Each disc has a pitch. The stereo position tells you which peg received it.
    SynthNote 1, pitches((size - 1) Mod 6), 130, 0.42, (toPeg - 2) * 0.72
End Sub

' Solve moves n discs from fromPeg to toPeg and uses viaPeg as the spare.
Sub Solve(n As Integer, fromPeg As Integer, toPeg As Integer, viaPeg As Integer)
    If n = 0 Then Exit Sub
    Solve n - 1, fromPeg, viaPeg, toPeg
    MoveDisc fromPeg, toPeg
    Solve n - 1, viaPeg, toPeg, fromPeg
End Sub

Dim p As Integer
Dim r As Integer
Dim s As Integer
pegCol(1) = 15
pegCol(2) = 40
pegCol(3) = 65

Cls
Locate 1, 3
Color 14
Print "Towers of Hanoi";
Color 8
Print "  -  " & DISCS & " discs, one move at a time, never on a smaller disc";

' The rods, the base and the peg names.
For p = 1 To 3
    For r = LIFTROW + 1 To BASEROW
        EraseAt r, pegCol(p)
    Next
Next
Locate BASEROW + 1, 3
Color 6
Print String(75, &H2550);
For p = 1 To 3
    Locate BASEROW + 1, pegCol(p)
    Color 6
    Print Chr(&H2569);
    Locate BASEROW + 2, pegCol(p)
    Color 7
    Print Mid("ABC", p, 1);
Next

' All discs start on peg A, the largest at the bottom.
For s = DISCS To 1 Step -1
    height(1) += 1
    stack(1, height(1)) = s
    DrawDisc s, BASEROW - height(1) + 1, pegCol(1)
Next
Sleep 400

SynthPatch 1, "mallet"
SynthEffect 1, "reverb", 0.24
Solve DISCS, 1, 3, 2
SynthNote 1, 72, 225, 0.4, -0.72, 120
SynthNote 1, 76, 225, 0.4, 0, 240
SynthNote 1, 84, 300, 0.4, 0.72, 360

Locate BASEROW + 7, 9
Color 14
Print "Solved in " & moves & " moves - the minimum for " & DISCS & " discs is 2^" & DISCS & " - 1 = " & totalMoves & ".";
Color 7
Sleep
