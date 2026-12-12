' Sprite Swarm
' ----------------------------------------------------------------------------
' Shows: thousands of DrawSprite calls per frame, Double arrays as particle
' state, KeyHit for the + and - keys, Millisecs for a frame-rate readout,
' SetAlpha for a see-through bar and a home-made random generator.
'
' 5,000 glowing orbs bounce around the screen. Press + or the up arrow for
' 500 more, - or the down arrow for 500 fewer (from 100 up to 20,000), and
' watch the frame rate in the bar at the top. Esc quits.
' The four orb pictures are painted pixel by pixel at start. Every orb keeps
' its position, its velocity and its picture in arrays. The readout counts
' the frames of each quarter second and divides by the time that really
' passed, so it shows what the machine manages, not what was asked for.

Const SW = 640
Const SH = 360
Const MAXORBS = 20000
Const FIRST = 5000
Const CHANGE = 500
Const FEWEST = 100
Const BARH = 26

Screen SW, SH

Dim px(MAXORBS - 1) As Double, py(MAXORBS - 1) As Double
Dim vx(MAXORBS - 1) As Double, vy(MAXORBS - 1) As Double
Dim look(MAXORBS - 1) As Integer
Dim orb(3) As Integer
Dim count, fps, framesSeen, lastTick As Integer
Dim seed As Integer = 2026
Dim plus, minus As Boolean

' NextRandom returns 0 to span - 1 from a 32-bit linear congruential
' generator. Integer arithmetic wraps around, which the formula relies on.
Function NextRandom(span As Integer) As Integer
    seed = seed * 1103515245 + 12345
    Return ((seed \ 65536) And 32767) Mod span
End Function

' MakeOrb paints one 7 x 7 orb: a pale core, a coloured body and a glint.
Function MakeOrb(r As Integer, g As Integer, b As Integer) As Integer
    Dim img As Integer = CreateImage(7, 7)
    Dim x, y, d As Integer
    For y = 0 To 6
        For x = 0 To 6
            d = (x - 3) * (x - 3) + (y - 3) * (y - 3)
            If d <= 2 Then
                SetPixel img, x, y, RGB((r + 255) \ 2, (g + 255) \ 2, (b + 255) \ 2)
            ElseIf d <= 10 Then
                SetPixel img, x, y, RGB(r, g, b)
            End If
        Next
    Next
    SetPixel img, 2, 2, RGB(255, 255, 255)
    Return img
End Function

' AddOrbs gives the orbs fromIdx to toIdx - 1 a random place, speed and
' picture. The speeds avoid zero, so every orb moves.
Sub AddOrbs(fromIdx As Integer, toIdx As Integer)
    Dim i As Integer
    For i = fromIdx To toIdx - 1
        px(i) = 8 + NextRandom(SW - 16)
        py(i) = BARH + 8 + NextRandom(SH - BARH - 16)
        vx(i) = (NextRandom(40) - 19.5) / 10
        vy(i) = (NextRandom(40) - 19.5) / 10
        look(i) = orb(NextRandom(4))
    Next
End Sub

' MoveAndDraw moves every orb one frame, bounces it off the screen edges
' and the bar, and draws it.
Sub MoveAndDraw()
    Dim i As Integer
    Dim x, y As Double
    Cls RGB(4, 6, 18)
    For i = 0 To count - 1
        x = px(i) + vx(i)
        y = py(i) + vy(i)
        If x < 4 Or x > SW - 4 Then
            vx(i) = -vx(i)
            x = px(i) + vx(i)
        End If
        If y < BARH + 4 Or y > SH - 4 Then
            vy(i) = -vy(i)
            y = py(i) + vy(i)
        End If
        px(i) = x
        py(i) = y
        DrawSprite look(i), x, y
    Next
End Sub

' ShowRate draws the bar. Every quarter second it turns the frames counted
' since the last update into frames per second.
Sub ShowRate()
    Dim tick As Integer = Millisecs()
    If tick - lastTick >= 250 Then
        fps = framesSeen * 1000 \ (tick - lastTick)
        framesSeen = 0
        lastTick = tick
    End If
    framesSeen += 1
    SetAlpha 0.6
    Rect 0, 0, SW, BARH, RGB(0, 0, 0)
    SetAlpha 1
    DrawText 10, 5, count & " sprites", RGB(255, 255, 255)
    If fps > 0 Then
        DrawText 160, 5, fps & " fps", RGB(140, 255, 160)
    Else
        DrawText 160, 5, "measuring", RGB(140, 255, 160)
    End If
    DrawText 260, 5, "+/- or arrows: more or fewer, Esc quits", RGB(170, 180, 210)
End Sub

' Paint the four orbs, scatter the first 5,000 and run until Esc.
orb(0) = MakeOrb(255, 120, 90)
orb(1) = MakeOrb(110, 200, 255)
orb(2) = MakeOrb(150, 255, 120)
orb(3) = MakeOrb(255, 210, 90)
count = FIRST
SynthPatch 1, "pluck"
SynthEffect 1, "autopan", 0.8, 0.74
AddOrbs 0, count
Do
    If KeyHit(KEY_ESCAPE) Then End
    plus = KeyHit(KEY_EQUALS) Or KeyHit(KEY_UP)
    minus = KeyHit(KEY_MINUS) Or KeyHit(KEY_DOWN)
    If plus And count < MAXORBS Then
        AddOrbs count, Min(count + CHANGE, MAXORBS)
        count = Min(count + CHANGE, MAXORBS)
    End If
    If minus Then count = Max(count - CHANGE, FEWEST)
    If plus Or minus Then SynthNote 1, 48 + 32 * count / MAXORBS, 140, 0.48
    MoveAndDraw
    ShowRate
    Flip
Loop
