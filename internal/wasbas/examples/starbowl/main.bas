' Starbowl | Ten pins made of separate parts. One Physics3D call per pin.
Import Alley
Dim pins(9), cam, ball, shots, down As Integer
Dim aim, clock, flight As Double

Function BowlingPin(x As Double, z As Double) As Integer
    Dim root As Integer = CreatePivot()
    PositionEntity root, x, 0.81, z
    ' All positions below are local to the same pivot.
    PinPart root, CreateCylinder(24), -0.705, 0.46, 0.19, &HF0FAFF
    PinPart root, CreateSphere(24), -0.39, 0.67, 0.81, &HF0FAFF
    PinPart root, CreateCone(24), 0.11, 0.62, 1.01, &HF0FAFF
    PinPart root, CreateCylinder(24), 0.30, 0.31, 0.45, &HF0FAFF
    PinPart root, CreateCylinder(24), 0.19, 0.34, 0.12, &HEE2947
    PinPart root, CreateCylinder(24), 0.36, 0.33, 0.08, &HEE2947
    PinPart root, CreateSphere(24), 0.58, 0.45, 0.47, &HF0FAFF
    Physics3D root
    BodyMaterial3D root, 0.39, 0.26
    Return root
End Function

Sub Rack()
    ClearWorld
    cam = BuildLane()
    Dim n As Integer = 0
    For row As Integer = 0 To 3
        For col As Integer = 0 To row
            pins(n) = BowlingPin((col-row*0.5)*1.13, -1.35-row*0.99)
            n += 1
        Next
    Next
    ball = CreateSphere(36)
    ScaleEntity ball, 0.98, 0.98, 0.98
    EntityColor ball, &HFF493E
    EntityPBR ball, 0.28, 0.16
    EntityShadow ball, True, True
    For hole As Integer = -1 To 1
        Dim dot As Integer = CreateSphere(12)
        EntityParent dot, ball, False
        ScaleEntity dot, 0.12, 0.12, 0.12
        PositionEntity dot, hole*0.095, 0.23+Abs(hole)*0.13, 0.42-Abs(hole)*0.11
        EntityColor dot, &H47182F
    Next
    aim = 0.12
    PositionEntity ball, aim, 0.5, 3.4
    shots = 0
    down = 0
    flight = 0
End Sub

Sub Roll()
    ' Keep the ball perfectly round, ignoring the decorative finger holes.
    Physics3D ball, 5, "sphere"
    BodyCCD3D ball
    SetVelocity3D ball, 0, 0, -13
    SetSpin3D ball, 1520, 0, 0
    shots += 1
    flight = 1.3
End Sub

Screen 960, 576
Rack
Do
    Dim dt As Double = DeltaTime()
    Dim tap As Boolean = MouseHit(1)
    Dim fire As Boolean = KeyHit(KEY_SPACE)
    If KeyHit(KEY_ESCAPE) Then Exit Do
    If KeyHit(KEY_R) OrElse (tap AndAlso MouseY() > 509) OrElse (down = 10 AndAlso (tap OrElse fire)) Then
        Rack
    ElseIf flight <= 0 Then
        If KeyDown(KEY_LEFT) Then aim -= 3.2*dt
        If KeyDown(KEY_RIGHT) Then aim += 3.2*dt
        If tap Then aim = (MouseX()-480)/76
        aim = Max(-2.51, Min(2.51, aim))
        PositionEntity ball, aim, 0.5, 3.4
        If tap OrElse fire Then Roll
    End If
    If flight > 0 Then
        flight -= dt
        If flight <= 0 Then
            RemoveBody3D ball
            RotateEntity ball, 0, 0, 0
            PositionEntity ball, aim, 0.5, 3.4
        End If
    End If
    clock += dt
    PhysicsStep3D
    down = 0
    For i As Integer = 0 To 9
        If EntityY(pins(i)) < 0.68 OrElse Abs(EntityX(pins(i))) > 3.1 OrElse EntityZ(pins(i)) < -6 Then down += 1
    Next
    RenderWorld cam
    Scoreboard cam, aim, clock, flight, shots, down
    Flip
Loop
