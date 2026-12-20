' PULSE 128 / sweep up to 128 filaments through a moving 3D surface. The two
' passes below keep solid lines and textured lights in separate batches.
Import engine
Import quality
Import light

Const TAU = 6.28318530718
Dim sx(16383), sy(16383), depth(16383), heat(16383) As Double
Dim px(16383), py(16383), pz(16383) As Double
Dim fromX(16383), fromY(16383), fromZ(16383) As Double
Dim previous As Integer = -1
Dim lastStrands, fromStrands As Integer
Dim crossing As Boolean
Dim tint(16383) As Integer
Dim warm() As Integer = {0, 3, 1, 0}
Dim cool() As Integer = {5, 5, 4, 3}
Dim palette() As Integer = {0, 1, 2, 0, 3, 4, 5, 6, 5, 4, 3, 4, 5, 6, 7, 5, 1, 2, 1, 0, 3, 4, 5, 7, 3, 0, 1, 2, 3, 4, 3, 7}

Public Sub Paint(scene As Integer, t As Double, age As Double, spin As Double, pitch As Double, kick As Double, body As Double, air As Double, voice As Double, blast As Double)
    Dim i, j, strand, k, f, origin As Integer
    Dim points As Integer = strands * 128
    Dim brightness As Double = Min(2.0, 64.0 / strands)
    Dim a, b, u, v, h, r, w, q, cz, sz, cx, ax, cy, ay As Double
    Dim x, y, z, tmp, lens, wobble, throb, noise, drive, yaw, tilt, roll As Double
    Dim wave, trail, alpha, pulse, ray, streak, size As Double
    Dim blend, arc, drift, fx, fy As Double
    ' Capture the last view in camera space. Each strand takes its own
    ' curved path through depth, even if a key interrupts a transition.
    If previous <> scene Then
        crossing = previous >= 0
        If crossing Then
            fromStrands = lastStrands
            For i = 0 To fromStrands * 128 - 1
                fromX(i) = px(i)
                fromY(i) = py(i)
                fromZ(i) = pz(i)
            Next
        End If
        previous = scene
    End If
    lastStrands = strands
    If age >= 1.6 Then crossing = False
    Sky t, warm(scene), cool(scene), blast
    drive = 0.26 * kick + 0.45 * voice
    throb = 1 + 0.12 * kick + 0.18 * voice + 0.19 * blast * blast
    yaw = spin + 0.31 * Sin(t * 0.53)
    tilt = pitch + 0.25 * Cos(t * 0.43)
    roll = 0.18 * Sin(t * 0.39) - 0.26
    If scene = 1 Then
        tilt = pitch + 0.12 * Sin(t * 0.5)
        roll = -0.13
    ElseIf scene = 2 Then
        yaw = spin + t * 0.38
        tilt = pitch + 0.32 * Cos(t * 0.51)
    ElseIf scene = 3 Then
        roll = t * 0.22
    End If
    cy = Cos(yaw)
    ay = Sin(yaw)
    cx = Cos(tilt)
    ax = Sin(tilt)
    cz = Cos(roll)
    sz = Sin(roll)
    pulse = (1 - blast) * 950
    For strand = 0 To strands - 1
        v = strand / (strands - 1.0)
        b = v * TAU
        If crossing Then
            ' Match the same part of the old surface even if detail changed.
            origin = CInt(v * (fromStrands - 1)) * 128
            blend = Max(0.0, Min(1.0, (age - 0.45 * v) / 1.15))
            blend = blend * blend * (3 - 2 * blend)
            arc = blend * (1 - blend) * 4
        End If
        For j = 0 To 127
            i = strand * 128 + j
            u = j / 128.0
            a = u * TAU
            ' The second set of 64 filaments shares the same 8,192 field samples.
            noise = field(i And 8191) / banks
            wobble = noise * (1.3 + drive * 5 + air * 2.8)
            If scene = 0 Then
                ' The corona. Three braided tides travel through a ring of plasma.
                a += 0.22 * Sin(b + t) + t * 0.17
                q = b + 3 * a + 0.85 * Sin(2 * a - t) + t * 0.71
                w = 79 + 37 * Cos(3 * a + t * 0.49) + 32 * drive
                r = 220 + w * Cos(q) + 28 * Sin(2 * b + 5 * a - t) + wobble
                x = r * Cos(a) * 1.24
                y = r * Sin(a) * 0.91
                z = w * Sin(q) + 91 * Cos(2 * a - t * 0.71) + wobble
                h = 0.5 + 0.43 * Cos(a - t * 0.22) + 0.07 * Sin(b + a)
            ElseIf scene = 1 Then
                ' A standing wave in a sheet of silk.
                q = a * 1.7 + b * 0.58 - t * 1.2
                w = 0.25 + 0.75 * Sin(a * 0.5)
                x = (u - 0.5) * 1370 + 34 * Sin(q)
                y = 116 * Sin(q) * w + (v - 0.5) * 230 + wobble
                y += (75 + 72 * drive) * Cos(2.5 * a - b * 0.41 + t) * w
                z = 380 * (v - 0.5) + 105 * Sin(b + a + t * 0.6)
                h = 0.52 + 0.3 * Cos(a + b * 0.5) + 0.17 * Sin(b + t)
            ElseIf scene = 2 Then
                ' A knotted tube. Its three lobes turn through the focal plane.
                q = a * 5 + b + t * 1.6
                r = 197 + 78 * Cos(3 * a) + (36 + 32 * drive) * Cos(q) + wobble
                x = r * Cos(2 * a) * 1.17
                y = r * Sin(2 * a)
                z = 131 * Sin(3 * a) + 54 * Sin(q) + wobble
                h = 0.5 + 0.38 * Sin(3 * a + t * 0.52) + 0.12 * Sin(b)
            Else
                ' Looking down the throat of a curved, moving light tunnel.
                q = v * 0.985 - t * 0.24
                q = q - Int(q)
                a += 1.8 * q + 0.21 * Sin(b)
                r = 82 + 248 * q + 35 * Cos(5 * a + q * 5 - t) + wobble
                x = Cos(a) * r + 131 * Sin(t * 0.8 - q * 4)
                y = Sin(a) * r + 94 * Cos(t * 0.6 + q * 4)
                z = -392 + q * 1050
                h = 0.51 + 0.34 * Sin(a * 3 + t + b) + 0.13 * Cos(b)
            End If
            ' Orbit camera, perspective, then a travelling radial impulse.
            tmp = x * cy + z * ay
            z = z * cy - x * ay
            x = tmp
            tmp = y * cx - z * ax
            z = y * ax + z * cx
            y = tmp
            tmp = x * cz - y * sz
            y = x * sz + y * cz
            x = tmp
            If crossing Then
                f = origin + j
                x = fromX(f) * (1 - blend) + x * blend
                y = fromY(f) * (1 - blend) + y * blend
                z = fromZ(f) * (1 - blend) + z * blend - arc * (180 + 96 * Cos(a + b))
                tmp = x - y * arc * 0.63
                y += x * arc * 0.63
                x = tmp
            End If
            px(i) = x
            py(i) = y
            pz(i) = z
            lens = 1040 / (1040 - z)
            wave = 0
            If blast > 0 Then
                ray = (Sqr(x * x + y * y) * lens - pulse) / 80
                wave = 1.0 / (1.0 + ray * ray)
            End If
            r = lens * (throb + wave * 0.42)
            sx(i) = 640 + x * r
            sy(i) = 353 + y * r
            depth(i) = lens
            tint(i) = palette(scene * 8 + CInt(h * 7))
            heat(i) = (0.32 + 0.21 * noise + 0.14 * body + 0.12 * kick + wave) * lens * brightness
        Next
    Next

    LineWidth 0.94
    For strand = 0 To strands - 1
        k = strand * 128
        For j = 0 To 127
            i = k + j
            f = i + 1
            If j = 127 Then f = k
            If j < 127 OrElse scene <> 1 Then
                SetAlpha Max(0.035, heat(i) * 0.49)
                Line sx(i), sy(i), sx(f), sy(f), hue(tint(i))
            End If
        Next
    Next

    For i = 0 To points - 1
        alpha = Max(0.03, heat(i))
        size = 0.28 + alpha * 0.87
        SetAlpha alpha
        DrawSprite glow, sx(i), sy(i), 0, size, tint(i)
        ' Dust thrown out from the filament inherits its position and spectrum.
        If (i And 3) = 0 Then
            trail = 1 + (0.33 + 0.37 * blast) * field(i And 8191) / banks
            x = 640 + (sx(i) - 640) * trail
            y = 353 + (sy(i) - 353) * trail
            SetAlpha alpha * 0.6
            DrawSprite glow, x, y, 0, 0.43 + 0.58 * alpha, tint(i)
        End If
    Next
    For i = 0 To points - 1 Step 23
        SetAlpha Max(0.0, heat(i) * 0.082)
        DrawSprite haze, sx(i), sy(i), 0, 1.3 * depth(i), tint(i)
    Next
    For j = 1 To 13
        drift = 63 + 62 * Sin(j * 2.7 + t * 0.38)
        strand = ((j * 17) Mod 64) * strands \ 64
        i = strand * 128 + CInt(Int(drift))
        drift -= Int(drift)
        fx = sx(i) + (sx(i + 1) - sx(i)) * drift
        fy = sy(i) + (sy(i + 1) - sy(i)) * drift
        streak = 0.65 + 0.41 * Sin(t * 2.7 + j) + drive * 0.68
        Flare fx, fy, streak * depth(i), tint(i)
    Next
    If blast > 0 Then
        SetAlpha blast * 0.47
        Circle 640, 353, pulse, hue(7), False
        SetAlpha blast * 0.33
        DrawSprite haze, 640, 353, 0, 11 * blast, cool(scene)
    End If
    SetAlpha 1
    SetBlend 0
End Sub
