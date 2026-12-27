' Pinwheel | Drop marbles through a motorised gate. Aim for the gold pocket.
' Body positions and velocities use pixels. A mass of zero fixes a body.
Const GOLD = &HFFBF46
Const INK = &H101633
Const AQUA = &H45D9CD
Dim marble(29), rotor, drive, goal, score, slot, direction As Integer
Dim colors() As Integer = {&HFF695E, GOLD, AQUA, &HA084FF, &H88C8FF}

Sub DropBall(px As Double)
    If marble(slot) > 0 Then RemoveBody2D marble(slot)
    Dim h As Integer = Ball2D(px, 88, 12, 1, colors(slot Mod 5))
    BodyMaterial2D h, 0.19, 0.57
    BodyCCD2D h
    marble(slot) = h
    slot = (slot + 1) Mod 30
End Sub

Sub BuildTrack()
    ClearPhysics2D
    For n As Integer = 0 To 29
        marble(n) = 0
    Next
    score = 0
    slot = 0
    direction = 1
    Dim rail As Integer
    For side As Integer = -1 To 1 Step 2
        rail = Box2D(480 + side * 395, 270, 10, 410, 0, &H457399)
        rail = Box2D(480 + side * 282, 164, 238, 12, 0, AQUA)
        RotateBody2D rail, -side * 19
        rail = Box2D(480 + side * 316, 328, 175, 12, 0, &H8F91FD)
        RotateBody2D rail, -side * 23
        rail = Box2D(480 + side * 72, 462, 10, 74, 0, GOLD)
    Next
    For n As Integer = 0 To 9
        rail = Ball2D(156 + n * 72, 392 + (n Mod 2) * 21, 8, 0, &H7098CB)
    Next
    rail = Floor2D(480, 499, 816, 14, &H3A5A89)
    ' A sensor reports entries without blocking the marble.
    goal = Box2D(480, 476, 128, 28, 0, &H815435)
    BodySensor2D goal
    Dim hub As Integer = Ball2D(480, 266, 9, 0, GOLD)
    rotor = Box2D(480, 266, 196, 16, 0.35, &HFF7661)
    drive = Hinge2D(hub, rotor, 480, 266)
    JointMotor2D drive, 105, 22000
    For n As Integer = 0 To 7
        DropBall 192 + n * 78
    Next
End Sub

Sub Paint()
    Cls INK
    For n As Integer = 0 To 20
        Line 88 + 39 * n, 67, 88 + 39 * n, 490, &H182243
    Next
    For n As Integer = 0 To 10
        Line 88, 72 + 39 * n, 874, 72 + 39 * n, &H182243
    Next
    Circle 480, 266, 105, &H36486B, False
    Circle 480, 266, 96, &H222E50, False
    DrawPhysics2D
    Circle 480, 266, 15, INK
    Circle 480, 266, 10, GOLD
    For n As Integer = 0 To 29
        Dim h As Integer = marble(n)
        If h > 0 Then Circle BodyX2D(h) - 4, BodyY2D(h) - 4, 3, &HFFF4E0
    Next
    TextSize 25
    DrawText 78, 20, "PINWHEEL", &HF4F5FF
    DrawText 679, 20, "GOALS  " & score, GOLD
    TextSize 15
    DrawText 304, 26, "2D   /   MARBLE MACHINE", AQUA
    DrawText 80, 529, "CLICK / SPACE   DROP", &HDAE6FF
    DrawText 389, 529, "REVERSE  [ V ]", AQUA
    DrawText 770, 529, "RESET  [ R ]", GOLD
End Sub

Screen 960, 576
BuildTrack
Do
    If KeyHit(KEY_ESCAPE) Then Exit Do
    Dim tap As Boolean = MouseHit(1)
    If KeyHit(KEY_R) OrElse (tap AndAlso MouseY() > 509 AndAlso MouseX() > 700) Then
        BuildTrack
    ElseIf KeyHit(KEY_V) OrElse (tap AndAlso MouseY() > 509 AndAlso MouseX() > 335) Then
        direction = -direction
        JointMotor2D drive, direction * 105, 22000
    ElseIf tap Then
        DropBall Max(105, Min(855, MouseX()))
    ElseIf KeyHit(KEY_SPACE) Then
        DropBall 480
    End If
    PhysicsStep2D
    For i As Integer = 0 To CollisionCount2D() - 1
        If CollisionA2D(i) = goal OrElse CollisionB2D(i) = goal Then score += 1
    Next
    Paint
    Flip
Loop
