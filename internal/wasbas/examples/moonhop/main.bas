' Moonhop | Give a hand-painted sprite a body, then use its ordinary X and Y.
' Space aims at the nearest star. Click to choose a direction yourself.
Import Art
Const GOLD = &HFFCF59
Const MILK = &HFFF4DE
Dim rabbit As New Sprite2D(BunnySheet(), 200, 320)
Dim star As Integer = StarImage()
Dim prize(6), score, jumps As Integer
Dim sx(6), sy(6), glow(6), age As Double

Sub StartRound()
    ClearPhysics2D
    score = 0
    jumps = 0
    Floor2D 480, 509, 960, 24, &H295968
    Box2D -8, 280, 20, 560, 0, &H224268
    Box2D 968, 280, 20, 560, 0, &H224268
    Box2D 480, 26, 960, 56, 0, &H152348
    rabbit.Position(200, 320)
    rabbit.Rotate(0)
    rabbit.Play(0, 3, 5)
    ' Physics fits the opaque pixels of the first frame and keeps the animation.
    Physics2D rabbit
    BodyMaterial2D rabbit.Body, 0.3, 0.84
    BodyCCD2D rabbit.Body
    LockRotation2D rabbit.Body
    SetVelocity2D rabbit.Body, 100, -130
    For i As Integer = 0 To 6
        sx(i) = 104 + 125*i
        sy(i) = 328 - 150*(i Mod 2) + 32*Cos(2*i)
        ' A plain picture works too. A sensor lets the rabbit pass through.
        prize(i) = Physics2D(star, sx(i), sy(i), 0)
        BodySensor2D prize(i)
        glow(i) = 0
    Next
End Sub

Sub Hop(aim As Double)
    Dim best As Double = 1e9
    Dim target As Integer
    For i As Integer = 0 To 6
        If prize(i) = 0 Then Continue For
        Dim d As Double = Abs(aim-sx(i))
        If d < best Then
            target = i
            best = d
        End If
    Next
    Dim t As Double = Max(0.55, Abs(sx(target)-rabbit.X)/720)
    Dim vx As Double = (sx(target)-rabbit.X)/t
    Dim vy As Double = (sy(target)-rabbit.Y)/t - 490.5*t
    SetVelocity2D rabbit.Body, vx, vy
    rabbit.Bump(0.24, 0.26)
    jumps += 1
End Sub

Screen 960, 576
StartRound
Do
    Dim dt As Double = DeltaTime()
    Dim tap As Boolean = MouseHit(1)
    Dim jump As Boolean = KeyHit(KEY_SPACE)
    If KeyHit(KEY_ESCAPE) Then Exit Do
    If KeyHit(KEY_R) OrElse (tap AndAlso MouseY() > 515) OrElse (score = 7 AndAlso (jump OrElse tap)) Then
        StartRound
    ElseIf tap Then
        Hop MouseX()
    ElseIf jump Then
        Hop rabbit.X
    End If
    age += dt
    rabbit.Update(dt)
    PhysicsStep2D
    NightSky age
    For i As Integer = 0 To 6
        If prize(i) <> 0 Then
            If Collided2D(rabbit.Body, prize(i)) Then
                RemoveBody2D prize(i)
                prize(i) = 0
                score += 1
                glow(i) = 0.6
            Else
                Halo sx(i), sy(i), 35 + 4*Sin(4*age+i), GOLD
            End If
        End If
        If glow(i) > 0 Then
            Sparkle sx(i), sy(i), 0.6-glow(i)
            glow(i) -= dt
        End If
    Next
    DrawPhysics2D
    Meadow age, rabbit.X, rabbit.Y
    TextSize 24
    DrawText 28, 14, "MOONHOP", MILK
    DrawText 358, 14, "STARS  " & score & " / 7", GOLD
    DrawText 757, 14, "HOPS  " & jumps, &H7FEAD7
    TextSize 18
    If score = 7 Then
        DrawText 145, 538, "ALL STARS CAUGHT!     CLICK OR PRESS SPACE TO PLAY AGAIN", GOLD
    Else
        DrawText 60, 538, "TAP A STAR TO HOP     /     SPACE  NEAREST STAR", MILK
        DrawText 774, 538, "R  RESET", &H7FEAD7
    End If
    Flip
Loop
