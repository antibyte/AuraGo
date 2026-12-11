' traffic.bas - 60 flying cars on ten looping lanes 1.4 km long above the streets (each a dark body with
' a white headlight bar and a tail bar in its neon colour, trailing light), a police cruiser with a
' flashing light bar and its siren, whooshes as cars pass the camera, and the hum and the rain at the
' listener
Import city

Public Const CARS = 60
Public Dim whooshes, police As Integer
Dim laneX() As Integer = {0, 0, 0, 0, 0, 0, 1, 1, 1, 1}
Dim laneDir() As Integer = {-1, 1, 1, -1, 1, -1, 1, -1, 1, -1}
Dim laneAt() As Double = {4, -4, -112, 112, 224, -224, 0, 112, -112, 224}
Dim laneY() As Double = {24, 30, 30, 52, 38, 60, 28, 36, 50, 64}
Dim laneV() As Double = {0, 0, 28, 36, 32, 26, 30, 34, 28, 38}
Dim laneN() As Integer = {14, 14, 4, 4, 4, 4, 4, 4, 4, 4}
Dim carLane(59) As Integer
Dim carH(59) As Integer
Dim carOff(59) As Double
Dim nextWhoosh(60) As Double
Dim trail(3) As Integer
Dim redBar, blueBar, sHum, sRain, sSiren, sWhoosh As Integer
Dim policeX As Double
Dim frame As Integer

' Heading is the yaw of lane L's cars (forward is -Z turned by yaw; yaw 90 faces -X).
Function Heading(L As Integer) As Double
    If laneX(L) = 1 Then Return -90.0 * laneDir(L)
    Return 90.0 + 90 * laneDir(L)
End Function

' Bar adds a box sx x sy x sz at x, y, z under pivot p, glowing in c at k (k 0: no glow).
Function Bar(p As Integer, x As Double, y As Double, z As Double, sx As Double, sy As Double, sz As Double, c As Integer, k As Double) As Integer
    Dim e As Integer = CreateCube()
    ScaleEntity e, sx, sy, sz
    PositionEntity e, x, y, z
    EntityColor e, RGB(40, 40, 46)
    If k > 0 Then EntityEmissive e, c, k
    EntityParent e, p
    Return e
End Function

' CarMaster builds a car of colour group g at the origin facing -Z: a dark metal body, a headlight bar
' RGB(200,225,255) x 3.2 (luminance 2.35) and a tail bar in the group's neon colour.
Function CarMaster(g As Integer) As Integer
    Dim p As Integer = CreatePivot()
    Dim e As Integer = Bar(p, 0, 0, 0, 1.8, 0.55, 3.8, 0, 0)
    EntityColor e, RGB(28, 30, 38)
    EntityPBR e, 0.8, 0.3
    e = Bar(p, 0, 0.05, -1.92, 1.6, 0.12, 0.08, RGB(200, 225, 255), 3.2)
    e = Bar(p, 0, 0.08, 1.92, 1.7, 0.22, 0.1, NeonCol(g), NeonGlow(g))
    Return p
End Function

' BuildTraffic makes four car masters and their trail emitters (the colour is per emitter), 56 copies,
' the police cruiser and the four sounds.
Public Sub BuildTraffic()
    Dim i, j, L, g, e As Integer
    Dim m(3) As Integer
    For g = 0 To 3
        m(g) = CarMaster(g)
        trail(g) = CreateEmitter(2400)
        EmitterRate trail(g), 0, 1.1
        EmitterMotion trail(g), 0, 0, 0, 0, 0
        EmitterLook trail(g), NeonCol(g), RGB(10, 6, 20), 1.2, 0.3
    Next
    laneV(0) = 1400 / 60
    laneV(1) = 1400 / 60
    i = 0
    For L = 0 To 9
        For j = 0 To laneN(L) - 1
            carLane(i) = L
            If L = 0 Then
                carOff(i) = 10 + j * 6
            ElseIf L = 1 Then
                carOff(i) = 660 + j * 8
                If j >= 7 Then carOff(i) = 1360 + (j - 7) * 8
            Else
                carOff(i) = j * 350 + NextRandom(120)
            End If
            If i < 4 Then carH(i) = m(i) Else carH(i) = CopyEntity(m(i Mod 4))
            RotateEntity carH(i), 0, Heading(L), 0
            i += 1
        Next
    Next
    police = CreatePivot()
    e = Bar(police, 0, 0, 0, 2, 0.6, 4.2, 0, 0)
    EntityColor e, RGB(210, 214, 224)
    EntityPBR e, 0.6, 0.3
    e = Bar(police, 0, 0.05, -2.12, 1.8, 0.12, 0.08, RGB(200, 225, 255), 3.2)
    redBar = Bar(police, -0.45, 0.4, 0, 0.8, 0.16, 0.4, 0, 0)
    blueBar = Bar(police, 0.45, 0.4, 0, 0.8, 0.16, 0.4, 0, 0)
    RotateEntity police, 0, -90, 0
    policeX = 0
    sHum = LoadSound("assets/hum.wav")
    sRain = LoadSound("assets/rain.wav")
    sSiren = LoadSound("assets/siren.wav")
    sWhoosh = LoadSound("assets/whoosh.wav")
End Sub

' StartAmbience loops the city's hum and the rain at the listener.
Public Sub StartAmbience(listener As Integer)
    EmitSound sHum, listener, 0.9, 1, True
    EmitSound sRain, listener, 0.5, 1, True
End Sub

' Whoosh lets car h at x, y, z whoosh past the camera at cx, cy, cz: within 24 m, once per 4 s per
' car (slot i), at most three a frame (n counts them).
Function Whoosh(i As Integer, h As Integer, x As Double, y As Double, z As Double, cx As Double, cy As Double, cz As Double, st As Double, n As Integer) As Integer
    If n >= 3 OrElse st < nextWhoosh(i) Then Return n
    If (x - cx) * (x - cx) + (y - cy) * (y - cy) + (z - cz) * (z - cz) >= 576 Then Return n
    EmitSound sWhoosh, h, 1.3, 0.85 + NextRandom(30) / 100
    nextWhoosh(i) = st + 4
    whooshes += 1
    Return n + 1
End Function

' UpdateTraffic moves every car along its lane (wrapping at +-700 m, outside the city in the haze),
' trails it, whooshes it past the camera, and flies the police over x = 0 at st = 30, 60, 90 ...
' with its siren from x = -150 and its light bar flashing at 4 Hz.
Public Sub UpdateTraffic(st As Double, cx As Double, cy As Double, cz As Double)
    Dim i, L, n, flash As Integer
    Dim u, s, x, y, z As Double
    For i = 0 To CARS - 1
        L = carLane(i)
        u = laneV(L) * st + carOff(i)
        u = u - Int(u / 1400) * 1400
        s = laneDir(L) * (u - 700)
        y = laneY(L)
        If laneX(L) = 1 Then
            x = s
            z = laneAt(L)
        Else
            x = laneAt(L)
            z = s
        End If
        PositionEntity carH(i), x, y, z
        If (frame + i) Mod 2 = 0 Then
            If laneX(L) = 1 Then PositionEntity trail(i Mod 4), x - 2.1 * laneDir(L), y + 0.08, z Else PositionEntity trail(i Mod 4), x, y + 0.08, z - 2.1 * laneDir(L)
            EmitBurst trail(i Mod 4), 1
        End If
        n = Whoosh(i, carH(i), x, y, z, cx, cy, cz, st, n)
    Next
    frame += 1
    u = (st - 30) * 1400 / 30 + 700
    x = u - Int(u / 1400) * 1400 - 700
    PositionEntity police, x, 46, 3
    If policeX < -150 AndAlso x >= -150 Then EmitSound sSiren, police, 4, 1
    policeX = x
    n = Whoosh(60, police, x, 46, 3, cx, cy, cz, st, n)
    flash = CInt(Int(st * 8)) Mod 2
    EntityEmissive redBar, RGB(255, 30, 30), 8 * flash
    EntityEmissive blueBar, RGB(40, 90, 255), 10 * (1 - flash)
End Sub
