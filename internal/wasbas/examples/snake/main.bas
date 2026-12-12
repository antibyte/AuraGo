' Snake
' ----------------------------------------------------------------------------
' Shows: real-time input with InKey (arrow keys and WASD), Sleep as the game
' clock, a ring buffer, a 2D Boolean array and a home-made random generator.
'
' Steer the snake to the stars. Every star makes it longer and faster. The
' game ends when the snake hits the wall or its own body. Arrow keys arrive
' from InKey as two characters, Chr(0) and a letter: H up, P down, K left and
' M right. The body lives in a ring buffer: the head index moves forward one
' slot per tick, and the tail is snakeLen - 1 slots behind it.

Const FW = 60
Const FH = 18
Const FX = 10
Const FY = 3
Const MAXLEN = FW * FH

Dim occupied(1 To FH, 1 To FW) As Boolean
Dim bodyX(MAXLEN - 1) As Integer
Dim bodyY(MAXLEN - 1) As Integer
Dim head As Integer
Dim snakeLen As Integer
Dim dx As Integer = 1
Dim dy As Integer = 0
Dim foodX As Integer
Dim foodY As Integer
Dim score As Integer = 0
Dim fruitFX As Integer = Bfxr("coin")
Dim wallFX As Integer = Bfxr("hurt")
Dim delay As Integer = 120
Dim seed As Integer = 2026
Dim wantQuit As Boolean = False

' NextRandom returns a number from 1 to span from a small LCG.
Function NextRandom(span As Integer) As Integer
    seed = (seed * 75 + 74) Mod 65537
    Return 1 + seed Mod span
End Function

' Plot draws text at field cell (x, y) in the given colour.
Sub Plot(x As Integer, y As Integer, ink As Integer, text As String)
    Locate FY + y, FX + x
    Color ink
    Print text;
End Sub

' PlaceFood puts a star on a random free cell.
Sub PlaceFood()
    Do
        foodX = NextRandom(FW)
        foodY = NextRandom(FH)
    Loop While occupied(foodY, foodX)
    Plot foodX, foodY, 12, "*"
End Sub

' DrawFrame draws the double-line wall around the field.
Sub DrawFrame()
    Dim y As Integer
    Color 9
    Locate FY, FX
    Print Chr(&H2554); String(FW, &H2550); Chr(&H2557);
    For y = 1 To FH
        Locate FY + y, FX
        Print Chr(&H2551);
        Locate FY + y, FX + FW + 1
        Print Chr(&H2551);
    Next
    Locate FY + FH + 1, FX
    Print Chr(&H255A); String(FW, &H2550); Chr(&H255D);
End Sub

' ShowScore writes the score line above the field.
Sub ShowScore()
    Locate 1, FX
    Color 15
    Print "SNAKE";
    Color 7
    Print "   score " & Right("    " & Str(score), 4) & "   length " & Right("   " & Str(snakeLen), 3);
End Sub

' InitSnake lays a snake of four cells in the middle row, heading right.
Sub InitSnake()
    Dim i As Integer
    snakeLen = 4
    For i = 0 To snakeLen - 1
        bodyX(i) = 7 + i
        bodyY(i) = FH \ 2
        occupied(bodyY(i), bodyX(i)) = True
        Plot bodyX(i), bodyY(i), 10, "o"
    Next
    head = snakeLen - 1
    Plot bodyX(head), bodyY(head), 14, "@"
End Sub

' ReadKey reads at most one key per tick and turns the snake. Turning back
' into its own neck is ignored.
Sub ReadKey()
    Dim k As String = InKey
    Dim nx As Integer = dx
    Dim ny As Integer = dy
    If k = Chr(0) Then k = k & InKey ' an arrow key: Chr(0) and a letter
    Select Case k
        Case "w", "W", Chr(0) & "H"
            nx = 0
            ny = -1
        Case "s", "S", Chr(0) & "P"
            nx = 0
            ny = 1
        Case "a", "A", Chr(0) & "K"
            nx = -1
            ny = 0
        Case "d", "D", Chr(0) & "M"
            nx = 1
            ny = 0
        Case "q", "Q", Chr(27)
            wantQuit = True
    End Select
    If nx <> -dx Or ny <> -dy Then
        dx = nx
        dy = ny
    End If
End Sub

' StepSnake moves the snake one cell; it returns False when the snake crashes.
Function StepSnake() As Boolean
    Dim nx As Integer = bodyX(head) + dx
    Dim ny As Integer = bodyY(head) + dy
    Dim tail As Integer
    Dim eating As Boolean
    If nx < 1 Or nx > FW Or ny < 1 Or ny > FH Then Return False
    eating = (nx = foodX And ny = foodY)
    If Not eating Then
        ' The tail moves on first, so the head may take its old cell.
        tail = (head - snakeLen + 1 + MAXLEN) Mod MAXLEN
        occupied(bodyY(tail), bodyX(tail)) = False
        Plot bodyX(tail), bodyY(tail), 0, " "
        snakeLen -= 1
    End If
    If occupied(ny, nx) Then Return False
    Plot bodyX(head), bodyY(head), 10, "o"
    head = (head + 1) Mod MAXLEN
    bodyX(head) = nx
    bodyY(head) = ny
    occupied(ny, nx) = True
    snakeLen += 1
    Plot nx, ny, 14, "@"
    If eating Then
        score += 10
        PlaySound fruitFX, 0.57, foodX / 30 - 1, 1 + (score Mod 60) / 150
        If delay > 60 Then delay -= 5
        ShowScore
        PlaceFood
    End If
    Return True
End Function

Cls
DrawFrame
InitSnake
ShowScore
PlaceFood
Locate FY + FH + 3, FX
Color 8
Print "Arrow keys or WASD steer, Q quits. Press a key to start.";
Sleep
Do
    ReadKey
    If wantQuit Then Exit Do
    If Not StepSnake() Then Exit Do
    Sleep delay
Loop

' The game-over box in the middle of the field.
If Not wantQuit Then PlaySound wallFX, 0.68, 0, 0.72
Color 15, 4
Locate FY + 7, FX + 18
Print Space(24);
Locate FY + 8, FX + 18
Print "       GAME  OVER       ";
Locate FY + 9, FX + 18
Print "     score " & Right("   " & Str(score), 4) & "         ";
Locate FY + 10, FX + 18
Print Space(24);
Color 7, 0
Locate FY + FH + 3, FX
Print "Thanks for playing. Press a key." & Space(24);
Sleep
