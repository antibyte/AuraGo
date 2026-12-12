' Star Catcher
' ----------------------------------------------------------------------------
' Shows: a graphics screen, sprites painted pixel by pixel with CreateImage
' and SetPixel, a frame loop with Flip, keyboard and mouse input, tones with
' Stereo bells, Bfxr and a home-made random generator.
'
' Stars and comets fall from the night sky. Move the woven basket with the
' arrow keys or the mouse: a caught star is worth 10 points, a caught comet
' costs one of three lives. The objects fall faster as the score grows.
' Space, Enter or a click starts a game; Esc quits.
' Every picture is made in code at start: the stars and hills of the sky are
' painted once into one big image, the sprites into small ones. The random
' generator is seeded from Millisecs() when the first game starts, so every
' game differs, while a headless test run with its virtual clock repeats.

Const SW = 640
Const SH = 360
Const MAXOBJ = 6
Const BASKETW = 56
Const BASKETY = 328
Const SPEED = 6

Screen SW, SH
Dim cometFX As Integer = Bfxr("boom")
SynthPatch 1, "bell"
SynthEffect 1, "reverb", 0.26

' The falling objects live in parallel arrays. objKind is 0 for a free
' slot, 1 for a star and 2 for a comet.
Dim objX(MAXOBJ - 1) As Double, objY(MAXOBJ - 1) As Double, objV(MAXOBJ - 1) As Double
Dim objKind(MAXOBJ - 1) As Integer
Dim starImg, cometImg, basketImg, sky As Integer
Dim score, mode, spawnWait, seed As Integer ' mode: 0 title, 1 playing, 2 game over
Dim lives As Integer = 3
Dim lastMouse As Integer = -1
Dim basketX As Double = SW / 2
Dim seeded, first, press As Boolean

' NextRandom returns 0 to span - 1 from a 32-bit linear congruential
' generator. Integer arithmetic wraps around, which the formula relies on.
Function NextRandom(span As Integer) As Integer
    seed = seed * 1103515245 + 12345
    Return ((seed \ 65536) And 32767) Mod span
End Function

' MakeStar paints a star: a white-hot core, a golden body and four rays.
Function MakeStar() As Integer
    Dim img As Integer = CreateImage(11, 11)
    Dim x, y, d As Integer
    For y = 0 To 10
        For x = 0 To 10
            d = Abs(x - 5) + Abs(y - 5)
            If d <= 1 Then
                SetPixel img, x, y, RGB(255, 255, 230)
            ElseIf d <= 3 Then
                SetPixel img, x, y, RGB(255, 200, 60)
            ElseIf x = 5 Or y = 5 Then
                SetPixel img, x, y, RGB(255, 230 - d * 15, 90)
            End If
        Next
    Next
    Return img
End Function

' MakeComet paints a red-hot head with a tail that cools towards the
' upper left.
Function MakeComet() As Integer
    Dim img As Integer = CreateImage(14, 14)
    Dim x, y, d As Integer
    For y = 0 To 13
        For x = 0 To 13
            d = (x - 9) * (x - 9) + (y - 9) * (y - 9)
            If d <= 9 Then
                SetPixel img, x, y, RGB(255, 240 - d * 12, 200 - d * 20)
            ElseIf Abs(x - y) <= 1 And x < 9 Then
                SetPixel img, x, y, RGB(110 + x * 15, 40 + x * 8, 30)
            End If
        Next
    Next
    Return img
End Function

' MakeBasket weaves a basket from two straw colours under a dark rim; its
' sides slope inwards towards the bottom.
Function MakeBasket() As Integer
    Dim img As Integer = CreateImage(BASKETW, 18)
    Dim x, y As Integer
    For y = 0 To 17
        For x = y \ 3 To BASKETW - 1 - y \ 3
            If y < 3 Then
                SetPixel img, x, y, RGB(150, 95, 40)
            ElseIf ((x \ 4) + (y \ 3)) Mod 2 = 0 Then
                SetPixel img, x, y, RGB(222, 176, 96)
            Else
                SetPixel img, x, y, RGB(184, 132, 64)
            End If
        Next
    Next
    Return img
End Function

' MakeSky paints the backdrop once: 140 stars and a row of hills. The rest
' stays transparent, so the dark blue of Cls shows through.
Function MakeSky() As Integer
    Dim img As Integer = CreateImage(SW, SH)
    Dim n, x, y As Integer
    For n = 1 To 140
        x = NextRandom(SW)
        y = NextRandom(SH - 60)
        SetPixel img, x, y, RGB(140 + NextRandom(110), 150 + NextRandom(100), 210)
    Next
    For x = 0 To SW - 1
        For y = SH - 12 - Abs((x Mod 160) - 80) \ 6 To SH - 1
            SetPixel img, x, y, RGB(18, 34 + (y Mod 5) * 4, 30)
        Next
    Next
    Return img
End Function

' StartGame seeds the random generator on the first press, empties the sky
' and resets score and lives.
Sub StartGame()
    Dim n As Integer
    If Not seeded Then
        seed = Millisecs()
        seeded = True
    End If
    For n = 0 To MAXOBJ - 1
        objKind(n) = 0
    Next
    score = 0
    lives = 3
    spawnWait = 20
    first = True
    mode = 1
    SynthNote 1, 72, 170, 0.48, -0.3
    SynthNote 1, 79, 230, 0.45, 0.3, 95
End Sub

' Spawn drops a new object from the top into a free slot. The first one of
' a game is a star above the middle; later ones fall anywhere, and about
' every fourth is a comet.
Sub Spawn()
    Dim n As Integer
    For n = 0 To MAXOBJ - 1
        If objKind(n) = 0 Then
            objY(n) = -12
            objV(n) = 1.5 + score / 200 + NextRandom(10) / 10
            objKind(n) = 1
            objX(n) = SW / 2
            If first Then
                first = False
            Else
                objX(n) = 20 + NextRandom(SW - 40)
                If NextRandom(4) = 0 Then objKind(n) = 2
            End If
            Exit Sub
        End If
    Next
End Sub

' Collect handles a caught object: a star scores with a rising chime, a
' comet costs a life with a burst of noise. The last life ends the game.
Sub Collect(n As Integer)
    If objKind(n) = 1 Then
        score += 10
        SynthNote 1, 76 + (score \ 10 Mod 5), 120, 0.43, basketX / 320 - 1
        SynthNote 1, 83 + (score \ 10 Mod 5), 160, 0.29, basketX / 320 - 1, 62
    Else
        lives -= 1
        PlaySound cometFX, 0.48, basketX / 320 - 1
        If lives = 0 Then mode = 2
    End If
    objKind(n) = 0
End Sub

' MoveObjects lets every object fall. The basket catches what reaches its
' rim within its width; the ground swallows the rest. A countdown spawns
' the next object, sooner as the score grows.
Sub MoveObjects()
    Dim n As Integer
    For n = 0 To MAXOBJ - 1
        If objKind(n) <> 0 Then
            objY(n) += objV(n)
            If objY(n) >= BASKETY And objY(n) < BASKETY + 10 And Abs(objX(n) - basketX) < BASKETW / 2 Then
                Collect n
            ElseIf objY(n) > SH + 10 Then
                objKind(n) = 0
            End If
        End If
    Next
    spawnWait -= 1
    If spawnWait <= 0 Then
        Spawn
        spawnWait = Max(15, 40 + NextRandom(30) - score \ 20)
    End If
End Sub

' MoveBasket follows the arrow keys, or the mouse as soon as it moves.
Sub MoveBasket()
    Dim mx As Integer = MouseX()
    If KeyDown(KEY_LEFT) Then basketX -= SPEED
    If KeyDown(KEY_RIGHT) Then basketX += SPEED
    If mx <> lastMouse Then
        If lastMouse >= 0 Then basketX = mx
        lastMouse = mx
    End If
    If basketX < BASKETW / 2 Then basketX = BASKETW / 2
    If basketX > SW - BASKETW / 2 Then basketX = SW - BASKETW / 2
End Sub

' DrawScene paints one frame: backdrop, objects, basket and texts.
Sub DrawScene()
    Dim n As Integer
    Cls RGB(6, 8, 28)
    DrawImage sky, 0, 0
    For n = 0 To MAXOBJ - 1
        If objKind(n) = 1 Then DrawSprite starImg, objX(n), objY(n)
        If objKind(n) = 2 Then DrawSprite cometImg, objX(n), objY(n)
    Next
    DrawImage basketImg, basketX - BASKETW / 2, BASKETY
    DrawText 12, 8, "SCORE " & score, RGB(255, 220, 120)
    DrawText SW - 92, 8, "LIVES " & lives, RGB(255, 130, 110)
    If mode = 0 Then
        TextSize 32
        DrawText 214, 130, "STAR CATCHER", RGB(255, 240, 180)
        TextSize 16
        DrawText 162, 180, "Arrow keys or the mouse move the basket.", RGB(200, 210, 255)
        DrawText 196, 204, "Space, Enter or a click starts.", RGB(200, 210, 255)
    ElseIf mode = 2 Then
        TextSize 32
        DrawText 236, 140, "GAME OVER", RGB(255, 150, 130)
        TextSize 16
        DrawText 186, 186, "Space, Enter or a click: new game", RGB(200, 210, 255)
    End If
End Sub

' Paint the pictures, then run one frame per Flip until Esc.
starImg = MakeStar()
cometImg = MakeComet()
basketImg = MakeBasket()
sky = MakeSky()
Do
    If KeyHit(KEY_ESCAPE) Then End
    press = KeyHit(KEY_SPACE) Or KeyHit(KEY_ENTER) Or MouseHit(1)
    If mode = 1 Then
        MoveBasket
        MoveObjects
    ElseIf press Then
        StartGame
    End If
    DrawScene
    Flip
Loop
