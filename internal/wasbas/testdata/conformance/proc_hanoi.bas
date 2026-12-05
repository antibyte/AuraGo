' proc_hanoi: recursive Towers of Hanoi; counts the moves and prints the first three of each run
Dim moves As Long
Sub Hanoi(n As Integer, src As String, dst As String, via As String)
    If n = 0 Then Exit Sub
    Hanoi n - 1, src, via, dst
    moves += 1
    If moves <= 3 Then Print "move "; src; "->"; dst
    Hanoi n - 1, via, dst, src
End Sub
Hanoi 3, "A", "C", "B"
Print moves
moves = 0
Hanoi 10, "A", "C", "B"
Print moves
