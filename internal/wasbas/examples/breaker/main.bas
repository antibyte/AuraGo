' Prism Breaker
' ----------------------------------------------------------------------------
' Shows: a wall painted once into an image and erased pixel by pixel, ball
' physics, mouse, touch and keyboard control, additive light with SetBlend,
' sparks, stereo glass and mallet voices and a home-made random generator.
'
' Bounce the ball into the wall of glass prisms. Steer the paddle with the
' mouse, a finger or the arrow keys; Space or a click launches the ball.
' Where the ball meets the paddle decides the angle it leaves at. Higher
' rows are worth more, and a cleared wall comes back for another round. A
' game has three balls; Esc quits.
' The whole wall is one image: a broken prism is erased from it with
' SetPixel, so drawing the wall costs a single DrawImage per frame. The glow
' around the ball and the sparks use additive blending, so overlapping light
' grows brighter instead of hiding what lies below.

Const SW = 640
Const SH = 360
Const COLS = 10
Const ROWS = 5
Const CELLW = 60
Const CELLH = 20
Const WALLX = 20
Const WALLY = 40
Const PADW = 80
Const PADY = 340
Const PADSPEED = 7
Const BALLSPEED = 4.5
Const SPARKS = 24

Screen SW, SH
Dim bounceFX As Integer = Bfxr("bounce")
Dim lostFX As Integer = Bfxr("hurt")
SynthPatch 1, "glass"
SynthEffect 1, "delay", 0.22, 126
SynthPatch 2, "mallet"

' Prism state and row colours, spark directions and the spark ring buffer.
Dim alive(ROWS - 1, COLS - 1) As Boolean
Dim hueR(ROWS - 1) As Integer, hueG(ROWS - 1) As Integer, hueB(ROWS - 1) As Integer
Dim dirX(7) As Double, dirY(7) As Double
Dim sparkX(SPARKS - 1) As Double, sparkY(SPARKS - 1) As Double
Dim sparkVX(SPARKS - 1) As Double, sparkVY(SPARKS - 1) As Double
Dim sparkLife(SPARKS - 1) As Integer, sparkRow(SPARKS - 1) As Integer
Dim wall, ballImg, glowImg, padImg As Integer
Dim mode, score, prismsLeft, nextSpark, seed, entry As Integer ' mode: 0 title, 1 ball waits, 2 ball flies, 3 game over
Dim balls As Integer = 3
Dim lastMouse As Integer = -1
Dim ballX, ballY, vx, vy As Double
Dim padX As Double = SW / 2
Dim seeded, press As Boolean

' NextRandom returns 0 to span - 1 from a 32-bit linear congruential
' generator. Integer arithmetic wraps around, which the formula relies on.
Function NextRandom(span As Integer) As Integer
    seed = seed * 1103515245 + 12345
    Return ((seed \ 65536) And 32767) Mod span
End Function

' PaintPrism paints prism (r, c) into the wall image: a light rim at the top
' and left, a dark edge at the bottom and right, and two faces split by the
' diagonal.
Sub PaintPrism(r As Integer, c As Integer)
    Dim x, y, ink As Integer
    Dim rim As Integer = RGB(Min(hueR(r) + 80, 255), Min(hueG(r) + 80, 255), Min(hueB(r) + 80, 255))
    Dim faceA As Integer = RGB(hueR(r), hueG(r), hueB(r))
    Dim faceB As Integer = RGB(hueR(r) * 3 \ 4, hueG(r) * 3 \ 4, hueB(r) * 3 \ 4)
    Dim edge As Integer = RGB(hueR(r) \ 3, hueG(r) \ 3, hueB(r) \ 3)
    For y = 2 To CELLH - 3
        For x = 2 To CELLW - 3
            If y = 2 Or x = 2 Then
                ink = rim
            ElseIf y = CELLH - 3 Or x = CELLW - 3 Then
                ink = edge
            ElseIf (x - 2) * (CELLH - 4) < (CELLH - 3 - y) * (CELLW - 4) Then
                ink = faceA
            Else
                ink = faceB
            End If
            SetPixel wall, c * CELLW + x, r * CELLH + y, ink
        Next
    Next
End Sub

' BuildWall raises a full wall; prisms that still stand are not repainted.
Sub BuildWall()
    Dim r, c As Integer
    For r = 0 To ROWS - 1
        For c = 0 To COLS - 1
            If Not alive(r, c) Then
                PaintPrism r, c
                alive(r, c) = True
            End If
        Next
    Next
    prismsLeft = ROWS * COLS
End Sub

' MakeSprites paints the ball, the soft glow around it and the paddle.
Sub MakeSprites()
    Dim x, y, d As Integer
    ballImg = CreateImage(11, 11)
    glowImg = CreateImage(25, 25)
    padImg = CreateImage(PADW, 10)
    For y = 0 To 24
        For x = 0 To 24
            d = (x - 12) * (x - 12) + (y - 12) * (y - 12)
            If d <= 25 Then SetPixel ballImg, x - 7, y - 7, RGB(255, 255 - d * 3, 220 - d * 4)
            If d < 144 Then SetPixel glowImg, x, y, RGB((144 - d) \ 8, (144 - d) \ 3, (144 - d) \ 2)
        Next
    Next
    For y = 0 To 9
        For x = 0 To PADW - 1
            If (x >= 3 And x < PADW - 3) Or (y >= 2 And y <= 7) Then SetPixel padImg, x, y, RGB(90 + y * 14, 200 - y * 6, 255)
        Next
    Next
End Sub

' Launch sends the ball up from the paddle at a slightly random angle.
Sub Launch()
    vx = (NextRandom(7) - 3) / 2
    vy = -BALLSPEED
    mode = 2
    PlaySound bounceFX, 0.55
End Sub

' StartGame seeds the random generator on the first press, mends the wall
' and launches the first of three balls.
Sub StartGame()
    If Not seeded Then
        seed = Millisecs()
        seeded = True
    End If
    BuildWall
    score = 0
    balls = 3
    Launch
End Sub

' Smash breaks prism (r, c): it scores by row, erases the prism from the
' wall image, rings a tone that rises with the row and throws eight sparks.
Sub Smash(r As Integer, c As Integer)
    Dim x, y, k As Integer
    alive(r, c) = False
    prismsLeft -= 1
    score += (ROWS - r) * 10
    For y = 2 To CELLH - 3
        For x = 2 To CELLW - 3
            SetPixel wall, c * CELLW + x, r * CELLH + y, -1
        Next
    Next
    SynthNote 1, 68 + (ROWS - r) * 3, 125, 0.48, (c - 4.5) / 5
    SynthNote 1, 75 + (ROWS - r) * 3, 80, 0.23, (c - 4.5) / 5, 37
    For k = 0 To 7
        sparkX(nextSpark) = WALLX + c * CELLW + CELLW \ 2
        sparkY(nextSpark) = WALLY + r * CELLH + CELLH \ 2
        sparkVX(nextSpark) = dirX(k) * (2 + NextRandom(3))
        sparkVY(nextSpark) = dirY(k) * (2 + NextRandom(3))
        sparkLife(nextSpark) = 24
        sparkRow(nextSpark) = r
        nextSpark = (nextSpark + 1) Mod SPARKS
    Next
    If prismsLeft = 0 Then BuildWall
End Sub

' LoseBall counts a ball that fell past the paddle; the next one waits on it.
Sub LoseBall()
    balls -= 1
    PlaySound lostFX, 0.72, 0, 0.66
    If balls = 0 Then mode = 3 Else mode = 1
End Sub

' MoveBall moves the flying ball one frame and bounces it off the side
' walls, the ceiling, the paddle and the prisms.
Sub MoveBall()
    Dim r, c As Integer
    ballX += vx
    ballY += vy
    If ballX < 6 Or ballX > SW - 6 Then
        vx = -vx
        ballX += vx
        SynthNote 2, 55, 60, 0.43, Max(-1.0, Min(1.0, ballX / 320 - 1))
    End If
    If ballY < 6 Then
        vy = -vy
        ballY += vy
        SynthNote 2, 67, 55, 0.42
    End If
    ' The further from the paddle's centre the ball lands, the flatter it leaves.
    If vy > 0 And ballY >= PADY - 10 And ballY <= PADY + 2 And Abs(ballX - padX) < PADW / 2 + 5 Then
        vy = -BALLSPEED
        vx = (ballX - padX) / 12
        PlaySound bounceFX, 0.52, 0, 0.92 + Abs(vx) * 0.09
    End If
    ' A prism under the ball centre that still stands breaks and bounces it.
    If ballY >= WALLY And ballY < WALLY + ROWS * CELLH And ballX >= WALLX And ballX < WALLX + COLS * CELLW Then
        r = CInt(Int((ballY - WALLY) / CELLH))
        c = CInt(Int((ballX - WALLX) / CELLW))
        If alive(r, c) Then
            vy = -vy
            Smash r, c
        End If
    End If
    If ballY > SH + 12 Then LoseBall
End Sub

' MovePaddle follows the arrow keys, or the mouse (or a finger) as soon as
' it moves. A waiting ball rides on the paddle.
Sub MovePaddle()
    Dim mx As Integer = MouseX()
    If KeyDown(KEY_LEFT) Then padX -= PADSPEED
    If KeyDown(KEY_RIGHT) Then padX += PADSPEED
    If mx <> lastMouse Then
        If lastMouse >= 0 Then padX = mx
        lastMouse = mx
    End If
    If padX < PADW / 2 Then padX = PADW / 2
    If padX > SW - PADW / 2 Then padX = SW - PADW / 2
    If mode <> 2 Then
        ballX = padX
        ballY = PADY - 9
    End If
End Sub

' DrawScene paints one frame. The glow and the sparks are added as light;
' each spark moves, falls a little and fades while it is drawn.
Sub DrawScene()
    Dim k, row, life As Integer
    Cls RGB(10, 8, 24)
    DrawImage wall, WALLX, WALLY
    SetBlend 1
    DrawSprite glowImg, ballX, ballY
    For k = 0 To SPARKS - 1
        If sparkLife(k) > 0 Then
            sparkLife(k) -= 1
            sparkX(k) += sparkVX(k)
            sparkY(k) += sparkVY(k)
            sparkVY(k) += 0.15
            row = sparkRow(k)
            life = sparkLife(k)
            Rect sparkX(k) - 2, sparkY(k) - 2, 4, 4, RGB(hueR(row) * life \ 24, hueG(row) * life \ 24, hueB(row) * life \ 24)
        End If
    Next
    SetBlend 0
    DrawSprite padImg, padX, PADY
    DrawSprite ballImg, ballX, ballY
    DrawText 12, 10, "SCORE " & score, RGB(255, 230, 150)
    DrawText SW - 92, 10, "BALLS " & balls, RGB(170, 230, 255)
    If mode = 0 Then
        TextSize 32
        DrawText 196, 170, "PRISM BREAKER", RGB(255, 240, 200)
        TextSize 16
        DrawText 136, 214, "Mouse, finger or arrow keys move the paddle.", RGB(200, 210, 255)
        DrawText 190, 238, "Space or a click starts the game.", RGB(200, 210, 255)
    ElseIf mode = 3 Then
        TextSize 32
        DrawText 236, 180, "GAME OVER", RGB(255, 160, 140)
        TextSize 16
        DrawText 214, 226, "Space or a click: new game", RGB(200, 210, 255)
    End If
End Sub

' Read the colours and directions, paint the pictures, then run until Esc.
For entry = 0 To ROWS - 1
    Read hueR(entry), hueG(entry), hueB(entry)
Next
For entry = 0 To 7
    Read dirX(entry), dirY(entry)
Next
wall = CreateImage(COLS * CELLW, ROWS * CELLH)
MakeSprites
BuildWall
Do
    If KeyHit(KEY_ESCAPE) Then End
    press = KeyHit(KEY_SPACE) Or MouseHit(1)
    MovePaddle
    Select Case mode
        Case 0, 3
            If press Then StartGame
        Case 1
            If press Then Launch
        Case Else
            MoveBall
    End Select
    DrawScene
    Flip
Loop

' Row colours (red, green, blue from the top row down) and unit vectors
' for the eight spark directions.
Data 255, 80, 110, 255, 170, 60, 140, 235, 90, 70, 200, 255, 175, 110, 255
Data 1, 0, 0.7071, 0.7071, 0, 1, -0.7071, 0.7071
Data -1, 0, -0.7071, -0.7071, 0, -1, 0.7071, -0.7071
