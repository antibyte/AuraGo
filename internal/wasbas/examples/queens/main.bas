' N queens
' ----------------------------------------------------------------------------
' Shows: backtracking recursion, bit operations with And, Or and Not, Long
' counters, a table, and a chess board drawn with box characters.
'
' Place N queens on an N x N board so that no two attack each other: no two
' share a row, a column or a diagonal. The search fills the board row by row.
' Three bit masks remember the attacked columns and the squares attacked
' along both diagonals; free And -free picks the lowest free square in one
' step. When a row has no free square left, the search backs up and tries the
' next square in the row before. N = 2 and N = 3 have no solution at all.

Const MAXN = 10
Const SHOWN = 8
Const BOARDTOP = 3
Const BOARDLEFT = 42

Dim fullMask As Integer
Dim boardSize As Integer
Dim solutions As Long
Dim nodes As Long
Dim placed(1 To MAXN) As Integer
Dim firstBoard(1 To MAXN) As Integer

' ColumnOf turns a single bit into its column number: 1 -> 1, 2 -> 2, 4 -> 3.
Function ColumnOf(bit As Integer) As Integer
    Dim c As Integer = 1
    Dim rest As Integer = bit
    Do While rest > 1
        rest \= 2
        c += 1
    Loop
    Return c
End Function

' Place tries every free square of the given row. cols holds the attacked
' columns; diagL and diagR hold the squares attacked along the diagonals,
' already shifted to this row.
Sub Place(row As Integer, cols As Integer, diagL As Integer, diagR As Integer)
    Dim free As Integer
    Dim bit As Integer
    Dim i As Integer
    If cols = fullMask Then
        ' Every column holds a queen: one more solution.
        solutions += 1
        If boardSize = SHOWN AndAlso solutions = 1 Then
            For i = 1 To SHOWN
                firstBoard(i) = placed(i)
            Next
        End If
        Exit Sub
    End If
    free = fullMask And Not (cols Or diagL Or diagR)
    Do While free <> 0
        bit = free And -free ' the lowest free square
        free -= bit
        nodes += 1
        placed(row) = ColumnOf(bit)
        Place row + 1, cols Or bit, (diagL Or bit) * 2, (diagR Or bit) \ 2
    Loop
End Sub

' BoardLine builds one horizontal line of the board from three corner or
' junction characters.
Function BoardLine(leftCh As Integer, midCh As Integer, rightCh As Integer) As String
    Dim s As String = Chr(leftCh)
    Dim c As Integer
    For c = 1 To SHOWN - 1
        s &= String(3, &H2500) & Chr(midCh)
    Next
    Return s & String(3, &H2500) & Chr(rightCh)
End Function

' Grouped writes a number with thousands separators: 34815 -> "34,815".
Function Grouped(value As Long) As String
    Dim digits As String = Str(value)
    Dim tail As String = ""
    Do While Len(digits) > 3
        tail = "," & Right(digits, 3) & tail
        digits = Left(digits, Len(digits) - 3)
    Loop
    Return digits & tail
End Function

' PadLeft right-aligns text in a field of the given width.
Function PadLeft(text As String, size As Integer) As String
    If Len(text) >= size Then Return text
    Return Space(size - Len(text)) & text
End Function

' Fixed2 writes a number of zero or more with two decimals: 0.5 -> "0.50".
Function Fixed2(x As Double) As String
    Dim hundredths As Long = CLng(Int(x * 100 + 0.5))
    Return Str(hundredths \ 100) & "." & Right("0" & Str(hundredths Mod 100), 2)
End Function

Dim n As Integer
Dim started As Double = Timer
Dim seconds As Double
Dim rank As Integer
Dim square As Integer

Cls
Color 14
Print "  N queens - every solution by backtracking"
Print
Color 15
Print PadLeft("N", 7); PadLeft("solutions", 13); PadLeft("nodes", 13)
Color 8
Print "    "; String(29, &H2500)
For n = 1 To MAXN
    fullMask = fullMask * 2 + 1
    boardSize = n
    solutions = 0
    nodes = 0
    Place 1, 0, 0, 0
    Color 7
    Print PadLeft(Str(n), 7);
    Color 10
    Print PadLeft(Grouped(solutions), 13);
    Color 11
    Print PadLeft(Grouped(nodes), 13)
Next
seconds = Timer - started
If seconds < 0 Then seconds += 86400 ' the clock passed midnight
Color 8
Print "    "; String(29, &H2500)
Print
Color 7
Print "  A node is one queen placed"
Print "  while searching."
Print "  Time: "; Fixed2(seconds); " s"

' The first solution for N = 8, drawn on the right.
Locate BOARDTOP, BOARDLEFT + 2
Color 14
Print "First solution for N = " & SHOWN;
Locate BOARDTOP + 1, BOARDLEFT + 2
Color 8
Print "  a   b   c   d   e   f   g   h";
Locate BOARDTOP + 2, BOARDLEFT + 2
Print BoardLine(&H250C, &H252C, &H2510);
For rank = 1 To SHOWN
    Locate BOARDTOP + 1 + 2 * rank, BOARDLEFT
    Color 7
    Print Str(SHOWN + 1 - rank); " ";
    For square = 1 To SHOWN
        Color 8
        Print Chr(&H2502);
        If firstBoard(rank) = square Then
            Color 14
            Print " Q ";
        ElseIf (rank + square) Mod 2 = 1 Then
            Print " . ";
        Else
            Print "   ";
        End If
    Next
    Color 8
    Print Chr(&H2502);
    Locate BOARDTOP + 2 + 2 * rank, BOARDLEFT + 2
    If rank < SHOWN Then
        Print BoardLine(&H251C, &H253C, &H2524);
    Else
        Print BoardLine(&H2514, &H2534, &H2518);
    End If
Next
Color 7
