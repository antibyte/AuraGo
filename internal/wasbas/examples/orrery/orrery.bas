' orrery.bas - the brass orrery: the generated model (Part F contract F.4) with its clip "Orbit", the
' eight parts a click can pick by their FindChild names, the clockwork's speed and its looping tick,
' the chimes, the sun's glow with the small lamp inside it that lights the planets' day sides, and the
' pulse of light on a picked planet
Import lights
Import paint

Public Const PLANETS = 8
Public Dim orr, sunLight As Integer
Public Dim speedIx As Integer = 1
Public Dim userSpeed As Boolean
Dim pivH(7) As Integer
Dim ballH(7) As Integer
Dim pivNames() As String = {"Sun", "Mercury", "Venus", "Earth", "Moon", "Mars", "Jupiter", "Saturn"}
Dim pitches() As Double = {0.5, 2.0, 1.6667, 1.5, 2.5, 1.25, 1.0, 0.75}
Dim speeds() As Double = {0.25, 1.0, 4.0}
Dim sTick, sChime As Integer
Dim pulseI As Integer = -1
Dim spd, spdT, clipSpeed, pulseT, sunLevel As Double
Dim ticking As Boolean
Const SUNI = 0.12
Public Const SUNPEAK = 2.4
Dim skinH(7) As Integer

' Mars (128 x 64): rust with dark maria in the low parts of the field and a small white cap at each pole.
Function Mars() As Integer
    Dim img As Integer = CreateImage(128, 64)
    Dim x, y, n, j, r, g, b As Integer
    Ramp 0, 96, 70, 38, 30, 112, 58, 40
    Ramp 97, 255, 150, 70, 40, 208, 122, 78
    For y = 0 To 63
        For x = 0 To 127
            n = Fl(x * 2, y * 2)
            j = (rt((x * 5 + y * 29) And 1023) - 128) \ 12
            r = pr(n) + j
            g = pg(n) + j
            b = pb(n) + j
            If y + n \ 80 < 3 OrElse 63 - y + n \ 80 < 2 Then
                r = 238
                g = 240
                b = 244
            End If
            SetPixel img, x, y, RGB(r, g, b)
        Next
    Next
    Return CreateTexture(img)
End Function

' Venus (128 x 64): pale yellow swirls, two sheared copies of the field laid across each other.
Function Venus() As Integer
    Dim img As Integer = CreateImage(128, 64)
    Dim x, y, n As Integer
    Ramp 0, 255, 196, 164, 96, 242, 224, 164
    For y = 0 To 63
        For x = 0 To 127
            n = (Fl(x * 2 + y * 2, y * 2) + Fl(x * 4 - y * 2, y * 4 + 31)) \ 2
            SetPixel img, x, y, RGB(pr(n), pg(n), pb(n))
        Next
    Next
    Return CreateTexture(img)
End Function

' Craters stamps count craters of radius 1-3 on a 128 x 64 image, the bright rim only on the sun side (upper left): a dark floor and a bright one-pixel rim.
Sub Craters(img As Integer, count As Integer, floorC As Integer, rimC As Integer)
    Dim k, cx, cy, rad, x, y, d As Integer
    For k = 1 To count
        cx = Rand(128)
        cy = 3 + Rand(58)
        rad = 1 + Rand(3)
        For y = Max(0, cy - rad - 1) To Min(63, cy + rad + 1)
            For x = Max(0, cx - rad - 1) To Min(127, cx + rad + 1)
                d = (x - cx) * (x - cx) + (y - cy) * (y - cy)
                If d <= rad * rad Then
                    SetPixel img, x, y, floorC
                ElseIf d <= (rad + 1) * (rad + 1) AndAlso x + y <= cx + cy Then
                    SetPixel img, x, y, rimC
                End If
            Next
        Next
    Next
End Sub

' Rock paints Mercury (moon = False) or the Moon (128 x 64): grey ground, with dark maria on the Moon, then craters.
Function Rock(moon As Boolean) As Integer
    Dim img As Integer = CreateImage(128, 64)
    Dim x, y, n As Integer
    If moon Then
        Ramp 0, 110, 84, 82, 80, 112, 108, 102
        Ramp 111, 255, 138, 134, 126, 172, 168, 158
    Else
        Ramp 0, 255, 112, 104, 96, 152, 142, 130
    End If
    For y = 0 To 63
        For x = 0 To 127
            n = Fl(x * 2, y * 2)
            SetPixel img, x, y, RGB(pr(n), pg(n), pb(n))
        Next
    Next
    If moon Then Craters img, 90, RGB(98, 94, 88), RGB(206, 200, 188) Else Craters img, 120, RGB(86, 78, 70), RGB(200, 190, 174)
    Return CreateTexture(img)
End Function

' Sun (128 x 64) paints the emissive map: granules, the field with a grain of random bytes, between amber and almost white.
Function Sun() As Integer
    Dim img As Integer = CreateImage(128, 64)
    Dim x, y, n As Integer
    Ramp 0, 255, 222, 200, 170, 255, 255, 255
    For y = 0 To 63
        For x = 0 To 127
            n = Max(0, Min(255, (Fl(x * 2, y * 2) * 3 + rt((x * 37 + y * 101) And 1023) * 5) \ 8 * 2 - 100))
            SetPixel img, x, y, RGB(pr(n), pg(n), pb(n))
        Next
    Next
    Return CreateTexture(img)
End Function

' PaintPlanet returns the texture of part i (0 the Sun .. 7 Saturn).
Function PaintPlanet(i As Integer) As Integer
    Prepare
    Select Case i
        Case 0
            Return Sun()
        Case 1
            Return Rock(False)
        Case 2
            Return Venus()
        Case 3
            Return Earth()
        Case 4
            Return Rock(True)
        Case 5
            Return Mars()
        Case 6
            Return Jupiter()
    End Select
    Return Saturn()
End Function

' Skin paints part i (the ball's alpha and shadow are set before the skin is parented, because those calls reach the whole subtree). Earth, Jupiter and Saturn carry vertex colours in the model, which would multiply any
' texture, so each gets a sphere of its own over its ball (the ball turns invisible but stays the pick
' target). The Sun's texture is its emissive map; the others are the ball's own colour map.
Sub Skin(i As Integer)
    Dim tex As Integer = PaintPlanet(i)
    Dim e As Integer
    skinH(i) = ballH(i)
    If i = 0 Then
        EntityTexture ballH(0), tex, "emissive"
    ElseIf i = 3 OrElse i >= 6 Then
        EntityAlpha ballH(i), 0
        EntityShadow ballH(i), False, False
        e = CreateSphere(48)
        ScaleEntity e, 2, 2, 2
        EntityParent e, ballH(i), False
        EntityTexture e, tex
        EntityPBR e, 0, 0.55
        EntityPickable e, False
        skinH(i) = e
    Else
        EntityTexture ballH(i), tex
        EntityColor ballH(i), RGB(255, 255, 255)
    End If
End Sub

' BuildOrrery loads the two sounds and the model, finds the eight pickable parts (the Sun, the
' planets' pivots and the Moon) and their balls, puts the small lamp into the sun, and starts the
' clip at speed 0, which holds its first pose.
Public Sub BuildOrrery()
    Dim i As Integer
    sTick = LoadSound("assets/tick.wav")
    sChime = LoadSound("assets/chime.wav")
    orr = LoadMesh("assets/orrery.glb")
    PositionEntity orr, 0, 0.001, 0
    For i = 0 To PLANETS - 1
        pivH(i) = FindChild(orr, pivNames(i))
        ballH(i) = FindChild(orr, pivNames(i) & "Ball")
        Skin i
    Next
    sunLight = CreateLight("point", RGB(255, 180, 100), 0)
    PositionEntity sunLight, 0, 0.441, 0
    LightRange sunLight, 0.8
    SunGlow 0
    Animate orr, 0, 0
End Sub

' SunGlow lights the sun to level f (0-1): amber emissive RGB(255,170,80) x 2.4 under the granule map
' (a saturated amber; above about 3 ACES turns it cream) and the lamp inside it at 0.12.
Public Sub SunGlow(f As Double)
    sunLevel = SUNPEAK * f
    EntityEmissive ballH(0), RGB(255, 170, 80), sunLevel
    LightColor sunLight, RGB(255, 180, 100), SUNI * f
End Sub

' LampClick is the lamp's pull switch: the tick played once and fast at the shade.
Public Sub LampClick()
    EmitSound sTick, shade, 0.9, 2.4
End Sub

' WakeChime is the low chime as the sun wakes.
Public Sub WakeChime()
    EmitSound sChime, ballH(0), 0.8, 0.5
End Sub

' SetSpeed sets the clockwork's target speed. A playing voice keeps its pitch, so the tick loop starts
' again at the new speed's pitch (Sqr: a quarter speed ticks an octave lower, 4x an octave higher).
Public Sub SetSpeed(v As Double)
    spdT = v
    If ticking Then
        StopSound sTick
        EmitSound sTick, orr, 0.55, Sqr(v), True
    End If
End Sub

' StartTick starts the looping tick at the orrery.
Public Sub StartTick()
    ticking = True
    EmitSound sTick, orr, 0.55, Sqr(spdT), True
End Sub

' SpeedKey: keys 1-3 choose a quarter, normal or four times speed, with a short chime.
Public Sub SpeedKey(i As Integer)
    speedIx = i
    userSpeed = True
    SetSpeed speeds(i)
    EmitSound sChime, orr, 0.35, 0.75 + 0.375 * i
End Sub

' Glow sets the extra glow v of part i; the sun keeps its own glow under it.
Sub Glow(i As Integer, v As Double)
    If i = 0 Then
        EntityEmissive ballH(0), RGB(255, 170, 80), sunLevel + v
    Else
        EntityEmissive skinH(i), RGB(255, 220, 170), v
    End If
End Sub

' RenderWorld advances the clip by the full frame time. Match the camera's capped time step
' on slow frames without restarting the clip. Fade a picked part's pulse over 1.2 s.
Public Sub UpdateClock(dt As Double, frameTime As Double)
    Dim u, rate As Double
    If spd <> spdT Then
        spd += (spdT - spd) * Min(1.0, dt * 2.2)
        If Abs(spdT - spd) < 0.002 Then spd = spdT
    End If
    rate = spd
    If frameTime > dt Then rate = spd * dt / frameTime
    If rate <> clipSpeed Then
        clipSpeed = rate
        Animate orr, 0, rate
    End If
    If pulseI >= 0 Then
        pulseT += dt
        u = Max(0.0, 1 - pulseT / 1.2)
        Glow pulseI, 2 * u * u
        If u = 0 Then pulseI = -1
    End If
End Sub

' PickPlanet chimes part i at its pitch and lets it pulse (luminance up to 1.5 over its own light).
Public Sub PickPlanet(i As Integer)
    EmitSound sChime, ballH(i), 0.9, pitches(i)
    If pulseI >= 0 AndAlso pulseI <> i Then Glow pulseI, 0
    pulseI = i
    pulseT = 0
End Sub

' PlanetOf returns the part (0 the Sun .. 7 Saturn) that a CameraPick handle belongs to, or -1. A
' click finds the nearest named ancestor, so a ball, an arm or a post all count.
Public Function PlanetOf(h As Integer) As Integer
    Dim i As Integer
    For i = 0 To PLANETS - 1
        If h = pivH(i) OrElse h = ballH(i) Then Return i
    Next
    Return -1
End Function

' PlanetPos is where part i's ball is now, in the world.
Public Function PlanetPos(i As Integer) As Vec3
    Return Vec3(EntityX(ballH(i), True), EntityY(ballH(i), True), EntityZ(ballH(i), True))
End Function
