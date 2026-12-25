' EISENFLUT - maths.bas: random numbers, own sine (the same bits everywhere), noise, colours, the projection
' and the small services that touch only the shared state.
Import state
Dim seed As Integer = 20471

Public Sub Reseed(s As Integer)
    seed = s And 2147483647
End Sub

' Rn is a random number from 0 to 1, from a linear congruential generator: the same game on every engine.
Public Function Rn() As Double
    seed = (seed * 1103515245 + 12345) And 2147483647
    Return (seed \ 65536) / 32768.0
End Function

Public Function RnR(a As Double, b As Double) As Double
    Return a + (b - a) * Rn()
End Function

Public Function SinR(a As Double) As Double
    Dim x As Double = a * 0.159154943091895
    x = x - Int(x + 0.5)
    Dim y As Double = 8 * x - 16 * x * Abs(x)
    Return y * (0.775 + 0.225 * Abs(y))
End Function

Public Function CosR(a As Double) As Double
    Return SinR(a + 1.5707963267949)
End Function

' AtnR is the angle of the direction x, y: AtnR(1, 0) = 90 degrees in radians, like atan2(y, x).
Public Function AtnR(y As Double, x As Double) As Double
    Dim ax As Double = Abs(x)
    Dim ay As Double = Abs(y)
    Dim m As Double = Max(ax, ay)
    If m < 0.0000001 Then Return 0
    Dim q As Double = Min(ax, ay) / m
    Dim s As Double = q * q
    Dim r As Double = ((-0.0464964749 * s + 0.15931422) * s - 0.327622764) * s * q + q
    If ay > ax Then r = 1.5707963267949 - r
    If x < 0 Then r = PI - r
    If y < 0 Then r = -r
    Return r
End Function

' YawTo is the yaw in degrees that turns -Z towards the direction dx, dz.
Public Function YawTo(dx As Double, dz As Double) As Double
    Return AtnR(-dx, -dz) * R2D
End Function

Public Function Clamp(v As Double, lo As Double, hi As Double) As Double
    Return Max(lo, Min(hi, v))
End Function

Public Function Mix(a As Double, b As Double, t As Double) As Double
    Return a + (b - a) * t
End Function

Public Function Smooth(a As Double, b As Double, v As Double) As Double
    Dim t As Double = Clamp((v - a) / (b - a), 0, 1)
    Return t * t * (3 - 2 * t)
End Function

' Wrap brings degrees into -180 to 180.
Public Function Wrap(a As Double) As Double
    Return a - 360 * Int((a + 180) / 360)
End Function

' Ease moves a towards b, rate per second, the same at every frame rate.
Public Function Ease(a As Double, b As Double, rate As Double) As Double
    Dim k As Double = 1 / (1 + rate * dt)
    Return b + (a - b) * k
End Function

Public Function Dist3(dx As Double, dy As Double, dz As Double) As Double
    Return Sqr(dx * dx + dy * dy + dz * dz)
End Function

Public Function MixRGB(a As Integer, b As Integer, t As Double) As Integer
    Dim k As Double = Clamp(t, 0, 1)
    Return RGB(CInt(Mix((a \ 65536) And 255, (b \ 65536) And 255, k)), CInt(Mix((a \ 256) And 255, (b \ 256) And 255, k)), CInt(Mix(a And 255, b And 255, k)))
End Function

' Hash2 is a number from 0 to 1 for a grid point; pure, so Parallel For bodies may call it.
Public Function Hash2(x As Integer, y As Integer, s As Integer) As Double
    Dim h As Integer = (x * 374761393 + y * 668265263 + s * 1274126177) And 2147483647
    h = ((h Xor (h \ 8192)) * 1103515245) And 2147483647
    Return ((h Xor (h \ 65536)) And 65535) / 65535.0
End Function

' Noise2 is smooth value noise from 0 to 1.
Public Function Noise2(x As Double, y As Double, s As Integer) As Double
    Dim xi As Integer = CInt(Int(x))
    Dim yi As Integer = CInt(Int(y))
    Dim fx As Double = x - xi
    Dim fy As Double = y - yi
    fx = fx * fx * fx * (fx * (fx * 6 - 15) + 10)
    fy = fy * fy * fy * (fy * (fy * 6 - 15) + 10)
    Dim a As Double = Hash2(xi, yi, s)
    Dim b As Double = Hash2(xi + 1, yi, s)
    Dim c As Double = Hash2(xi, yi + 1, s)
    Dim d As Double = Hash2(xi + 1, yi + 1, s)
    Return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy
End Function

' Project puts a world point on the screen: prX, prY in pixels and prD, its depth in metres (at most 0: behind).
Public Sub Project(x As Double, y As Double, z As Double)
    Dim dx As Double = x - camX
    Dim dy As Double = y - camY
    Dim dz As Double = z - camZ
    Dim h As Double = camFov * D2R * 0.5
    Dim k As Double = SH * 0.5 * CosR(h) / SinR(h)
    prD = dx * fX + dy * fY + dz * fZ
    If prD < 0.1 Then
        prX = -9999
        prY = -9999
        Exit Sub
    End If
    prX = SW * 0.5 + (dx * rX + dy * rY + dz * rZ) * k / prD
    prY = SH * 0.5 - (dx * uX + dy * uY + dz * uZ) * k / prD
End Sub

Public Function TargetNew(kind As Integer) As Integer
    Dim i As Integer
    For i = 0 To TGMAX
        If tgKind(i) = 0 Then
            tgKind(i) = kind
            tgGen(i) += 1
            tgDmg(i) = 0
            tgY(i) = -999
            Return i
        End If
    Next
    Return -1
End Function

Public Sub TargetFree(i As Integer)
    If i >= 0 Then tgKind(i) = 0
End Sub

Public Sub TargetAt(i As Integer, x As Double, y As Double, z As Double, r As Double)
    If i < 0 Then Exit Sub
    tgX(i) = x
    tgY(i) = y
    tgZ(i) = z
    tgR(i) = r
End Sub

' TargetHurt returns and clears the damage that a slot has taken since the last call.
Public Function TargetHurt(i As Integer) As Double
    If i < 0 Then Return 0
    Dim d As Double = tgDmg(i)
    tgDmg(i) = 0
    Return d
End Function

Public Sub HurtPlayer(d As Double, x As Double, z As Double)
    plDmg += d
    plHitX = x
    plHitZ = z
End Sub

' Reward adds score with the combo multiplier.
Public Sub Reward(points As Integer, metal As Integer)
    combo += 1
    comboT = 3
    score += points * Min(8, 1 + combo \ 25)
    scrap += metal
End Sub

Public Sub AskWalker(kind As Integer, x As Double, z As Double)
    If reqN > 15 Then Exit Sub
    reqKind(reqN) = kind
    reqX(reqN) = x
    reqZ(reqN) = z
    reqN += 1
End Sub

' Lap charges the time since the last Lap to system k of the engine room.
Public Sub Lap(k As Integer)
    Dim t As Double = Timer
    sysMs(k) = sysMs(k) * 0.92 + (t - lapT) * 80
    lapT = t
End Sub
