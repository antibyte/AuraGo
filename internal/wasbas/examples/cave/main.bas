' Cave Flyer
' ----------------------------------------------------------------------------
' Shows: a scrolling, tilting Camera, physics in fixed time steps with
' FixedStep, keyboard, mouse and gamepad input (JoyDown), a ring buffer for
' an endless level, triangles, sprites painted in code and Sound.
'
' Fly a small ship through an endless cave. Hold Space, the up arrow, the
' mouse button or gamepad button 0 to climb; let go to sink. The cave gets
' narrower the further you fly, and touching the rock ends the flight.
' Space, a click or button 0 starts a new one; Esc quits.
' The physics runs in fixed steps of 1/60 s, so the ship flies the same on
' fast and slow displays: FixedStep tells how many steps the time since the
' last frame holds. The cave is made of segments 80 pixels wide; a ring of
' 16 of them holds the part around the ship, and new ones are added ahead
' as it flies. The camera follows the ship and leans with its climb.

Const SW = 640
Const SH = 360
Const SEG = 80
Const RING = 16
Const DT = 1 / 60
Const PULL = 0.2
Const FLY = 3
Const STARTX = 320
Const STARTY = 170

Screen SW, SH
Dim crashFX As Integer = Bfxr("boom")
Dim startFX As Integer = Bfxr("warp")
SynthPatch 1, "noise"
SynthFilter 1, "lowpass", 430, 4
SynthEnvelope 1, 55, 125, 0.74, 145
SynthPatch 2, "bass"

' capTop and capBot hold the rock edges of the segments in the ring.
Dim capTop(RING - 1) As Integer, capBot(RING - 1) As Integer
Dim shipImg, flameImg, mode, made, center, seed, best As Integer ' mode: 0 title, 1 flying, 2 crashed
Dim shipX As Double = STARTX
Dim shipY As Double = STARTY
Dim vy As Double
Dim thrust, seeded, pad, padWas, press As Boolean

' NextRandom returns 0 to span - 1 from a 32-bit linear congruential
' generator. Integer arithmetic wraps around, which the formula relies on.
Function NextRandom(span As Integer) As Integer
    seed = seed * 1103515245 + 12345
    Return ((seed \ 65536) And 32767) Mod span
End Function

' MakeShip paints the ship (a hull, a cockpit and a red fin) and its flame.
Sub MakeShip()
    Dim x, y As Integer
    shipImg = CreateImage(26, 14)
    flameImg = CreateImage(8, 10)
    For y = 0 To 13
        For x = 0 To 25
            If (x - 15) * (x - 15) + (y - 6) * (y - 6) <= 6 Then
                SetPixel shipImg, x, y, RGB(120, 220, 255)
            ElseIf (x - 12) * (x - 12) * 16 + (y - 8) * (y - 8) * 144 <= 2304 Then
                SetPixel shipImg, x, y, RGB(215 - y * 7, 220 - y * 7, 235 - y * 5)
            ElseIf x <= 6 And y >= x + 1 And y < 8 Then
                SetPixel shipImg, x, y, RGB(220, 70, 60)
            End If
        Next
    Next
    For y = 0 To 9
        For x = 0 To 7
            If Abs(2 * x - 7) <= 10 - y Then
                If y < 4 Then
                    SetPixel flameImg, x, y, RGB(255, 240, 150)
                Else
                    SetPixel flameImg, x, y, RGB(255, 150 - y * 10, 40)
                End If
            End If
        Next
    Next
End Sub

' AddSegment appends the next segment to the ring. The gap shrinks from 240
' to 110 pixels while its centre wanders up and down.
Sub AddSegment()
    Dim gap As Integer = Max(110, 240 - 2 * made)
    Dim k As Integer = made Mod RING
    center = center + NextRandom(41) - 20
    If center < 120 Then center = 120
    If center > 240 Then center = 240
    capTop(k) = center - gap \ 2
    capBot(k) = center + gap \ 2
    made += 1
End Sub

' FillCave adds segments until the cave reaches far enough ahead of the ship.
Sub FillCave()
    Do While made * SEG < shipX + 720
        AddSegment
    Loop
End Sub

' Distance is how far the ship has flown, in metres of 10 pixels.
Function Distance() As Integer
    Return CInt(Int((shipX - STARTX) / 10))
End Function

' StartGame seeds the random generator on the first press and builds a new
' cave in front of the ship.
Sub StartGame()
    If Not seeded Then
        seed = Millisecs()
        seeded = True
    End If
    shipX = STARTX
    shipY = STARTY
    vy = 0
    made = 0
    center = 180
    FillCave
    mode = 1
    PlaySound startFX, 0.37, 0, 1.6
End Sub

' Crash ends the flight; the best distance stays for the next one.
Sub Crash()
    mode = 2
    thrust = False
    best = Max(best, Distance())
    SynthStop 1
    PlaySound crashFX, 0.62, 0, 0.79
    SynthNote 2, 34, 400, 0.55
End Sub

' StepShip advances the ship by one fixed step of 1/60 s and checks it
' against the rock edges, interpolated between the segments around it.
Sub StepShip()
    Dim j, k, k1 As Integer
    Dim f, top, bot As Double
    Dim wasOn As Boolean = thrust
    thrust = KeyDown(KEY_SPACE) Or KeyDown(KEY_UP) Or MouseDown(1) Or JoyDown(0)
    If thrust And Not wasOn Then SynthNote 1, 40, 0, 0.54
    If wasOn And Not thrust Then SynthStop 1
    If thrust Then vy -= PULL Else vy += PULL
    If vy < -4 Then vy = -4
    If vy > 4 Then vy = 4
    shipY += vy
    shipX += FLY
    FillCave
    j = CInt(Int(shipX / SEG))
    f = (shipX - j * SEG) / SEG
    k = j Mod RING
    k1 = (j + 1) Mod RING
    top = capTop(k) + (capTop(k1) - capTop(k)) * f
    bot = capBot(k) + (capBot(k1) - capBot(k)) * f
    If shipY - 6 < top Or shipY + 6 > bot Then Crash
End Sub

' DrawScene paints one frame: cave and ship through the camera, which looks
' ahead of the ship and leans with its climb, then the texts without it.
Sub DrawScene()
    Dim j, k, k1 As Integer
    Dim x As Double
    Dim k0 As Integer = CInt(Int((shipX - 180) / SEG))
    Cls RGB(12, 10, 26)
    Camera shipX + 160, SH / 2, 1, vy * 1.5
    For j = k0 To k0 + 9
        k = j Mod RING
        k1 = (j + 1) Mod RING
        x = j * SEG
        Triangle x, -60, x + SEG, -60, x, capTop(k), RGB(74, 58, 96)
        Triangle x + SEG, -60, x + SEG, capTop(k1), x, capTop(k), RGB(74, 58, 96)
        Triangle x, SH + 60, x + SEG, SH + 60, x, capBot(k), RGB(58, 70, 90)
        Triangle x + SEG, SH + 60, x + SEG, capBot(k1), x, capBot(k), RGB(58, 70, 90)
    Next
    If thrust Then DrawSprite flameImg, shipX - 4, shipY + 10, vy * 4
    DrawSprite shipImg, shipX, shipY, vy * 4
    CameraOff
    DrawText 12, 10, "DISTANCE " & Distance() & " m", RGB(255, 230, 160)
    DrawText SW - 130, 10, "BEST " & best & " m", RGB(170, 220, 255)
    If mode = 0 Then
        TextSize 32
        DrawText 226, 130, "CAVE FLYER", RGB(255, 240, 200)
        TextSize 16
        DrawText 96, 180, "Hold Space, Up, the mouse button or pad button 0 to climb.", RGB(200, 210, 255)
        DrawText 186, 204, "Space, a click or button 0 starts.", RGB(200, 210, 255)
    ElseIf mode = 2 Then
        TextSize 32
        DrawText 254, 140, "CRASHED", RGB(255, 150, 130)
        TextSize 16
        DrawText 172, 186, "Space, a click or button 0: fly again", RGB(200, 210, 255)
    End If
End Sub

' Paint the sprites and a first cave for the title, then run until Esc.
MakeShip
center = 180
FillCave
Do
    If KeyHit(KEY_ESCAPE) Then End
    ' Physics first: one step for every 1/60 s since the last frame.
    Do While FixedStep(DT)
        If mode = 1 Then StepShip
    Loop
    ' A pad button has no hit counter, so a press is down now but not before.
    pad = JoyDown(0)
    press = KeyHit(KEY_SPACE) Or KeyHit(KEY_UP) Or MouseHit(1) Or (pad And (Not padWas))
    padWas = pad
    If mode <> 1 And press Then StartGame
    DrawScene
    Flip
Loop
