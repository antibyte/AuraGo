' Game of Life
' ----------------------------------------------------------------------------
' Shows: 2D arrays with wrap-around, DATA strings, animation with Locate and
' Sleep, and InKey.
'
' John Conway's cellular automaton: a live cell with two or three live
' neighbours survives, a dead cell with exactly three is born, and every
' other cell dies or stays empty. The field wraps around at its edges, so a
' glider that leaves at the bottom comes back at the top. It starts with Bill
' Gosper's glider gun, which fires a new glider every 30 generations.
' Each cell keeps the number of its live neighbours. A generation first
' collects the cells that change and then toggles them; only a toggled cell
' updates the counts of its eight neighbours, so quiet regions cost little.

Const FH = 21
Const FW = 78
Const TOP = 3
Const LEFTCOL = 2
Const GENERATIONS = 120
Const DELAY = 50

Dim alive(1 To FH, 1 To FW) As Boolean
Dim nbrs(1 To FH, 1 To FW) As Integer
Dim rowUp(1 To FH) As Integer
Dim rowDown(1 To FH) As Integer
Dim colLeft(1 To FW) As Integer
Dim colRight(1 To FW) As Integer
Dim changeY(1 To FH * FW) As Integer
Dim changeX(1 To FH * FW) As Integer
Dim population As Integer = 0
Dim generation As Integer = 0

' Ink gives every band of 13 columns its own colour.
Function Ink(x As Integer) As Integer
    Select Case x \ 13
        Case 0
            Ink = 9
        Case 1
            Ink = 11
        Case 2
            Ink = 10
        Case 3
            Ink = 14
        Case 4
            Ink = 12
        Case Else
            Ink = 13
    End Select
End Function

' Toggle flips one cell, draws it and updates the counts of its neighbours.
Sub Toggle(y As Integer, x As Integer)
    Dim above As Integer = rowUp(y)
    Dim beneath As Integer = rowDown(y)
    Dim west As Integer = colLeft(x)
    Dim east As Integer = colRight(x)
    Dim delta As Integer = 1
    alive(y, x) = Not alive(y, x)
    Locate TOP + y - 1, LEFTCOL + x - 1
    If alive(y, x) Then
        Color Ink(x)
        Print "O";
        population += 1
    Else
        Print " ";
        population -= 1
        delta = -1
    End If
    nbrs(above, west) += delta
    nbrs(above, x) += delta
    nbrs(above, east) += delta
    nbrs(y, west) += delta
    nbrs(y, east) += delta
    nbrs(beneath, west) += delta
    nbrs(beneath, x) += delta
    nbrs(beneath, east) += delta
End Sub

' NextGeneration finds every cell that changes, then toggles them all. The
' two passes keep the counts of the old generation while deciding.
Sub NextGeneration()
    Dim y As Integer
    Dim x As Integer
    Dim n As Integer
    Dim count As Integer = 0
    Dim c As Integer
    For y = 1 To FH
        For x = 1 To FW
            n = nbrs(y, x)
            If alive(y, x) Then
                If n < 2 Or n > 3 Then
                    count += 1
                    changeY(count) = y
                    changeX(count) = x
                End If
            ElseIf n = 3 Then
                count += 1
                changeY(count) = y
                changeX(count) = x
            End If
        Next
    Next
    For c = 1 To count
        Toggle changeY(c), changeX(c)
    Next
    generation += 1
End Sub

' ShowStatus writes the generation and the number of live cells.
Sub ShowStatus()
    Locate 1, 50
    Color 7
    Print "generation " & Right("   " & Str(generation), 4) & "   cells " & Right("    " & Str(population), 5);
End Sub

' DrawFrame draws a box around the field.
Sub DrawFrame()
    Dim y As Integer
    Color 8
    Locate TOP - 1, LEFTCOL - 1
    Print Chr(&H250C); String(FW, &H2500); Chr(&H2510);
    For y = TOP To TOP + FH - 1
        Locate y, LEFTCOL - 1
        Print Chr(&H2502);
        Locate y, LEFTCOL + FW
        Print Chr(&H2502);
    Next
    Locate TOP + FH, LEFTCOL - 1
    Print Chr(&H2514); String(FW, &H2500); Chr(&H2518);
End Sub

' Wrap-around tables: above row 1 is the last row, left of column 1 the last
' column, and so on.
Dim row As Integer
Dim col As Integer
For row = 1 To FH
    rowUp(row) = row - 1
    rowDown(row) = row + 1
Next
rowUp(1) = FH
rowDown(FH) = 1
For col = 1 To FW
    colLeft(col) = col - 1
    colRight(col) = col + 1
Next
colLeft(1) = FW
colRight(FW) = 1

Cls
DrawFrame
Locate 1, 2
Color 15
Print "Conway's Game of Life";
Color 8
Print "  -  Gosper glider gun";

' The gun, one DATA string per row; "O" is a live cell.
Dim pattern As String
For row = 1 To 9
    Read pattern
    For col = 1 To Len(pattern)
        If Mid(pattern, col, 1) = "O" Then Toggle row + 1, col + 1
    Next
Next
ShowStatus

Dim g As Integer
Dim k As String
Do
    For g = 1 To GENERATIONS
        Sleep DELAY
        NextGeneration
        ShowStatus
    Next
    ' Wait for a key: Q quits, any other key runs the next generations.
    Locate 25, 2
    Color 14
    Print "Q quits, any other key runs " & GENERATIONS & " more generations.";
    Sleep
    k = InKey
    Do While InKey <> ""
    Loop
    Locate 25, 2
    Print Space(60);
Loop Until k = "" OrElse UCase(k) = "Q"

Locate 25, 2
Color 7
Print "Stopped after " & generation & " generations.";

Data "........................O..........."
Data "......................O.O..........."
Data "............OO......OO............OO"
Data "...........O...O....OO............OO"
Data "OO........O.....O...OO.............."
Data "OO........O...O.OO....O.O..........."
Data "..........O.....O.......O..........."
Data "...........O...O...................."
Data "............OO......................"
