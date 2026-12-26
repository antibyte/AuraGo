' Immediate-mode effects. Movement and random streams live in the program's Wasm instance.
' Coordinates below are local, Y up. A stamp is a billboard (1), a floor (2),
' an upright sheet (3) or a spherical shell (4). The 2D command flattens these to plane 0.
Const __FX_GLOW = 0
Const __FX_STAR = 1
Const __FX_SHARD = 2
Const __FX_RING = 3
Const __FX_FLAME = 4
Const __FX_BOLT = 5
Const __FX_SIGIL = 6
Const __FX_BUBBLE = 7
Const __FX_SMOKE = 8
Const __FX_GATE = 9
Const __FX_CURTAIN = 10
Const __FX_RIPPLE = 11
Const __FX_RAYS = 12
Const __FX_GRID = 13
Const __FX_TAIL = 14
Const __FX_SNOW = 15
Const __FX_LEAF = 16
Const __FX_HEX = 17
Const __FX_FLARE = 18
Const __FX_CLOUD = 19
Const __FX_BEAM = 20
Const __FX_SLASH = 21
Const __FX_FLUID = 22
Const __FX_STONE = 23
Const __FX_HEART = 24
Const __FX_ICE = 25
Const __FX_SWIRL = 26
Const __FX_CROSS = 27
' Screen-only sampler kinds 28..47 follow the coloured stamps.
Const __FX_DISTORT = 28
Dim __fxSpatial As Boolean
Dim __fxX, __fxY, __fxZ, __fxSize, __fxTime, __fxDensity, __fxAlpha As Double
Dim __fxRotation, __fxCosR, __fxSinR As Double
Dim __fxColor, __fxLight As Integer
Dim __fxSeed As Long

Private Function __FxName(id As Integer) As String
    Select Case id
        Case 1
            Return "fire"
        Case 2
            Return "sparkles"
        Case 3
            Return "lightning"
        Case 4
            Return "explosion"
        Case 5
            Return "spellcast"
        Case 6
            Return "smoke"
        Case 7
            Return "fireworks"
        Case 8
            Return "portal"
        Case 9
            Return "shockwave"
        Case 10
            Return "healing"
        Case 11
            Return "rain"
        Case 12
            Return "snow"
        Case 13
            Return "confetti"
        Case 14
            Return "bubbles"
        Case 15
            Return "hearts"
        Case 16
            Return "slash"
        Case 17
            Return "laser"
        Case 18
            Return "muzzleflash"
        Case 19
            Return "comet"
        Case 20
            Return "fireflies"
        Case 21
            Return "aurora"
        Case 22
            Return "plasma"
        Case 23
            Return "nebula"
        Case 24
            Return "ripple"
        Case 25
            Return "sunburst"
        Case 26
            Return "vortex"
        Case 27
            Return "hologram"
        Case 28
            Return "frost"
        Case 29
            Return "toxic"
        Case 30
            Return "eclipse"
        Case 31
            Return "meteorshower"
        Case 32
            Return "blizzard"
        Case 33
            Return "crystalburst"
        Case 34
            Return "fountain"
        Case 35
            Return "spiritwisps"
        Case 36
            Return "tornado"
        Case 37
            Return "orbitalstrike"
        Case 38
            Return "thruster"
        Case 39
            Return "meteor"
        Case 40
            Return "galaxy"
        Case 41
            Return "northernlights"
        Case 42
            Return "reactor"
        Case 43
            Return "supernova"
        Case 44
            Return "waterfall"
        Case 45
            Return "lightpillars"
        Case 46
            Return "singularity"
        Case 47
            Return "forcefield"
        Case 48
            Return "icespikes"
        Case 49
            Return "lavageyser"
        Case 50
            Return "wormhole"
        Case 51
            Return "blur"
        Case 52
            Return "motionblur"
        Case 53
            Return "zoomblur"
        Case 54
            Return "spinblur"
        Case 55
            Return "transform"
        Case 56
            Return "smudge"
        Case 57
            Return "swirl"
        Case 58
            Return "pinch"
        Case 59
            Return "bulge"
        Case 60
            Return "wave"
        Case 61
            Return "ripplewarp"
        Case 62
            Return "heatwave"
        Case 63
            Return "frostedglass"
        Case 64
            Return "pixelate"
        Case 65
            Return "mirror"
        Case 66
            Return "kaleidoscope"
        Case 67
            Return "shear"
        Case 68
            Return "squeeze"
        Case 69
            Return "tunnel"
        Case 70
            Return "slices"
    End Select
    Return ""
End Function

Public Function EffectName2D(index As Integer) As String
    If index < 1 OrElse index > 50 Then Return ""
    If index > 30 Then index = index + 20
    Return __FxName(index)
End Function

Public Function EffectName3D(index As Integer) As String
    If index < 1 OrElse index > 30 Then Return ""
    If index > 10 Then index = index + 20
    Return __FxName(index)
End Function

Private Function __FxIndex(label As String) As Integer
    Dim key As String = LCase(Trim(label))
    Select Case key
        Case "magic", "magic spell cast", "magicspellcast", "spell"
            Return 5
        Case "bolt"
            Return 3
        Case "sparkle"
            Return 2
    End Select
    Dim count As Integer = 50
    If __fxSpatial Then count = 30
    For i As Integer = 1 To count
        Dim id As Integer = i
        If i > 30 OrElse (__fxSpatial AndAlso i > 10) Then id = i + 20
        If key = __FxName(id) Then Return id
    Next
    __Raise(5)
    Return 0
End Function

Private Function __FxPalette(id As Integer) As Integer
    Select Case id
        Case 1
            Return &HFF6819
        Case 2
            Return &HFFD86B
        Case 3
            Return &H589BFF
        Case 4
            Return &HFF6416
        Case 5
            Return &H9752FF
        Case 6
            Return &H9DAECF
        Case 7
            Return &HFF357B
        Case 8
            Return &H18F2C2
        Case 9
            Return &H4AABFF
        Case 10
            Return &H20F5A4
        Case 11
            Return &H71C8FF
        Case 12, 32
            Return &HC8F3FF
        Case 13
            Return &HFF4777
        Case 14
            Return &H58CFFF
        Case 15
            Return &HFF407A
        Case 16
            Return &H66F8FF
        Case 17
            Return &HFD224B
        Case 18
            Return &HFF9D28
        Case 19
            Return &HFF6A20
        Case 20
            Return &HDEFF34
        Case 21
            Return &H12FFA5
        Case 22
            Return &H9546FF
        Case 23
            Return &H965CFF
        Case 24, 34
            Return &H39BFFF
        Case 25
            Return &HFFA83B
        Case 26
            Return &H1FDEFF
        Case 27
            Return &H21E7FF
        Case 28, 33
            Return &H63D8FF
        Case 29
            Return &H80FC27
        Case 30
            Return &HFF8723
        Case 31
            Return &HFF611B
        Case 35
            Return &H2FFFD9
        Case 36
            Return &H70D6FF
        Case 37
            Return &HFF493B
        Case 38
            Return &H448BFF
        Case 39
            Return &HFF9B23
        Case 40
            Return &HBCA7FF
        Case 41
            Return &H32FFC3
        Case 42
            Return &H09CBFF
        Case 43
            Return &HFF8F38
        Case 44
            Return &H57CAFF
        Case 45
            Return &HFFC35A
        Case 46
            Return &HE779FF
        Case 47
            Return &H31CDFF
        Case 48
            Return &H95F6FF
        Case 49
            Return &HFF4D0A
        Case 50
            Return &H7075FF
    End Select
    Return &HFFFFFF
End Function

' All calls rebuild the same stream from the supplied seed. Even negative seeds
' and random access to a single frame leave the application's Rnd untouched.
Private Function __FxRandom() As Double
    __fxSeed = (__fxSeed * 48271) Mod 2147483647
    Return __fxSeed / 2147483647.0
End Function

Private Function __FxFrac(v As Double) As Double
    Return v - Int(v)
End Function

' Sine in turns, range reduced to [-pi/2, pi/2] so Wasm needs no host trig calls.
Private Function __FxWave(turns As Double) As Double
    Dim v As Double = 0.25 - Abs(__FxFrac(turns + 0.25) - 0.5)
    Dim x As Double = v * 6.283185307179586
    Dim u As Double = x * x
    Return x * (1 - u / 6 * (1 - u / 20 * (1 - u / 42 * (1 - u / 72 * (1 - u / 110 * (1 - u / 156))))))
End Function

Private Sub __FxDraw(kind As Integer, x As Double, y As Double, z As Double, w As Double, h As Double, turn As Double, ink As Integer, strength As Double, Optional plane As Integer = 1, Optional phase As Double = 0)
    If w <= 0 OrElse h <= 0 OrElse strength <= 0 Then Return
    Dim px, py, pz As Double
    If __fxSpatial Then
        px = x * __fxCosR + z * __fxSinR
        pz = z * __fxCosR - x * __fxSinR
        py = y
        If plane <> 1 Then turn = turn + __fxRotation
    Else
        px = x * __fxCosR + y * __fxSinR
        py = x * __fxSinR - y * __fxCosR
        turn = turn + __fxRotation
        plane = 0
    End If
    __FxStamp(plane, kind, __fxX + px * __fxSize, __fxY + py * __fxSize, __fxZ + pz * __fxSize, w * __fxSize, h * __fxSize, turn, __fxTime + phase, ink, strength * __fxAlpha)
End Sub

Public Sub Effect2D(name As String, x As Double, y As Double, Optional size As Double = 96, Optional age As Double = -1, Optional tint As Integer = -1, Optional density As Double = 1, Optional speed As Double = 1, Optional rotation As Double = 0, Optional opacity As Double = 1, Optional seed As Integer = 1)
    __FxPlay(False, name, x, y, 0, size, age, tint, density, speed, rotation, opacity, seed)
End Sub

Public Sub Effect3D(name As String, x As Double, y As Double, z As Double, Optional size As Double = 1, Optional age As Double = -1, Optional tint As Integer = -1, Optional density As Double = 1, Optional speed As Double = 1, Optional rotation As Double = 0, Optional opacity As Double = 1, Optional seed As Integer = 1)
    __FxPlay(True, name, x, y, z, size, age, tint, density, speed, rotation, opacity, seed)
End Sub

Private Sub __FxPlay(spatial As Boolean, label As String, x As Double, y As Double, z As Double, size As Double, age As Double, tint As Integer, density As Double, speed As Double, rotation As Double, opacity As Double, seed As Integer)
    If Not (size > 0 AndAlso size <= 1000000 AndAlso density >= 0 AndAlso density <= 4 AndAlso opacity >= 0 AndAlso opacity <= 1) Then __Raise(5)
    If Not ((age = -1 OrElse age >= 0) AndAlso age <= 100000000 AndAlso speed >= 0 AndAlso speed <= 100 AndAlso Abs(rotation) <= 100000000) Then __Raise(5)
    If Not (Abs(x) <= 1e12 AndAlso Abs(y) <= 1e12 AndAlso Abs(z) <= 1e12) Then __Raise(5)
    __fxSpatial = spatial
    Dim id As Integer = __FxIndex(label)
    If opacity = 0 Then Return
    Dim automatic As Boolean = age = -1
    If automatic Then age = Millisecs() / 1000.0
    __fxTime = age * speed
    If id >= 51 Then
        ' Width carries radius, height carries strength. Never emit a tint or a mote.
        If density = 0 Then Return
        Dim phase As Double = __fxTime + ((seed Mod 1024) - 1) * 0.61803398875
        phase = phase - Int(phase / 4096) * 4096
        __FxStamp(0, __FX_DISTORT + id - 51, x, y, 0, size, density, rotation - 360 * Int(rotation / 360), phase, 0, opacity)
        Return
    End If
    __fxSeed = (CLng(seed) + 2147483648) Mod 2147483646 + 1
    __fxX = x
    __fxY = y
    __fxZ = z
    __fxSize = size
    __fxDensity = density
    __fxAlpha = opacity
    __fxRotation = rotation - 360 * Int(rotation / 360)
    __fxCosR = __FxWave(__fxRotation / 360 + 0.25)
    __fxSinR = __FxWave(__fxRotation / 360)
    If tint = -1 Then tint = __FxPalette(id)
    __fxColor = tint And &HFFFFFF
    __fxLight = ((__fxColor And &HFEFEFE) \ 2) + &H808080
    Select Case id
        Case 4, 7, 9, 16, 18, 33, 43
            If automatic Then __fxTime = __FxFrac(__fxTime / 1.5) * 1.5
            If __fxTime >= 1.5 Then Return
        Case Else
            __fxTime = __FxTime - Int(__fxTime / 4096) * 4096
    End Select
    __FxLayers(id)
    __FxMotes(id)
End Sub

' Large silhouettes and light sources. Motion is analytical, so a replay
' can seek backwards without retaining an emitter or running a warm-up loop.
Private Sub __FxLayers(id As Integer)
    Dim t As Double = __fxTime
    Dim p As Double = t / 1.5
    Dim fade As Double = (1 - p) * (1 - p)
    Dim pulse As Double = __FxWave(t * 0.8)
    Dim c As Integer = __fxColor
    Dim b As Integer = __fxLight
    Dim i As Integer
    Dim u, r As Double
    Select Case id
        Case 1  ' Fire
            __FxDraw(__FX_GLOW, 0, -0.46, 0, 2.4, 1.6, 0, c, 0.45 + pulse * 0.06, 2)
            __FxDraw(__FX_FLAME, 0, 0, 0, 1.35, 2.25, 0, c, 1)
            If __fxSpatial Then
                __FxDraw(__FX_FLAME, 0, -0.16, 0, 1.15, 1.8, 60, c, 0.56, 3, 5)
                __FxDraw(__FX_FLAME, 0, -0.18, 0, 1.25, 1.7, 150, c, 0.55, 3, 2)
            End If
        Case 2  ' Sparkles
            __FxDraw(__FX_GLOW, 0, 0, 0, 2, 1.8, 0, c, 0.16)
        Case 3  ' Lightning forks
            __FxDraw(__FX_BOLT, 0, 0, 0, 1.3, 2.3, 0, c, 1)
            For i = -1 To 1 Step 2
                __FxDraw(__FX_BOLT, i * 0.24, -0.22, i * 0.26, 0.68, 1.2, -i * 26, c, 0.54, 1, i * 3)
            Next
            __FxDraw(__FX_FLARE, 0, -1.05, 0, 1.95, 0.65, 0, b, 0.7, 2)
        Case 4, 7, 33, 43  ' Expanding fronts
            r = 0.12 + 2.55 * (1 - fade)
            __FxDraw(__FX_FLARE, 0, 0, 0, 3, 1.6, 0, b, 1.65 * fade * fade)
            If id = 4 OrElse id = 43 Then
                __FxDraw(__FX_CLOUD, 0, 0, 0, r, r, -30 * t, c, fade * 2.2)
                __FxDraw(__FX_RING, 0, 0, 0, r * 1.4, r * 1.4, 0, c, fade, 2)
            End If
            If id = 43 Then
                __FxDraw(__FX_RAYS, 0, 0, 0, r * 1.7, r * 1.7, 0, b, fade)
                __FxDraw(__FX_HEX, 0, 0, 0, r, r, t * 80, c, fade, 4)
            End If
        Case 5  ' Spellcast
            __FxDraw(__FX_GLOW, 0, 0, 0, 2.6, 2.6, 0, c, 0.36, 2)
            __FxDraw(__FX_SIGIL, 0, 0, 0, 2.14, 2.14, t * 19, c, 1, 2)
            __FxDraw(__FX_SIGIL, 0, 0.035, 0, 1.28, 1.28, -t * 36, b, 0.79, 2)
            __FxDraw(__FX_FLARE, 0, 0, 0, 0.9, 0.72, 0, b, 0.8 + pulse * 0.15)
            If __fxSpatial Then
                __FxDraw(__FX_HEX, 0, 0.53 + 0.09 * pulse, 0, 0.54, 0.54, t * 39, b, 1, 4)
                __FxDraw(__FX_BEAM, 0, 0.53, 0, 0.45, 1.75, 0, c, 0.62)
            End If
        Case 8  ' Portal
            __FxDraw(__FX_GATE, 0, 0, 0, 2.1, 2.36, 0, c, 1, 3)
            __FxDraw(__FX_SWIRL, 0, 0, 0.02, 1.56, 1.75, 0, c, 0.75, 3)
            If __fxSpatial Then __FxDraw(__FX_RING, 0, -0.91, 0, 2.35, 1.41, 0, b, 0.67, 2)
        Case 9  ' Shockwave
            For i = 0 To 2
                u = p - i * 0.069
                r = 3.2 * (1 - (1 - u) * (1 - u))
                __FxDraw(__FX_RING, 0, 0.018 * i, 0, r, r, 0, c, fade * (1.45 - i * 0.37), 2)
            Next
            __FxDraw(__FX_GLOW, 0, 0, 0, 1.8, 1.8, 0, b, fade * fade)
        Case 10  ' Healing
            For i = 0 To 2
                u = __FxFrac(t * 0.53 + i / 3.0)
                r = 1.35 + 0.55 * u
                __FxDraw(__FX_RING, 0, u * 1.35 - 0.62, 0, r, r, 0, c, u * (1 - u) * 2.6, 2)
            Next
            __FxDraw(__FX_CROSS, 0, pulse * 0.075, 0, 0.8, 0.8, 0, c, 1)
        Case 16  ' Sword slash
            __FxDraw(__FX_SLASH, 0, 0, 0, 2.48, 1.95, 260 * p - 36, c, fade * fade * 1.6)
            __FxDraw(__FX_SLASH, 0, -0.07, 0, 2, 1.54, 280 * p - 64, b, fade * fade)
        Case 17  ' Laser
            __FxDraw(__FX_BEAM, 0, 0, 0, 0.46 + pulse * 0.07, 2.65, 90, c, 1.5)
            __FxDraw(__FX_FLARE, 1.04, 0, 0, 1, 0.42, 0, b, 1.3)
        Case 18  ' Muzzle flash
            __FxDraw(__FX_FLAME, 0.15, 0, 0, 1.1, 2.6, 90, c, fade * fade * 1.6)
            __FxDraw(__FX_STAR, -0.45, 0, 0, 1.38, 1.38, t * 95, b, fade * fade * 2)
        Case 19, 39  ' Comet / meteor
            __FxDraw(__FX_TAIL, -0.2, 0.1, 0, 2.6, 0.74, 24, c, 1)
            __FxDraw(__FX_FLARE, 0.65, -0.28, 0, 1.5, 0.86, 0, b, 1)
            If id = 39 Then __FxDraw(__FX_STONE, 0.65, -0.28, 0, 0.48, 0.48, t * 70, c, 1, 4)
        Case 21, 41  ' Curtains of light
            For i = 0 To 2
                __FxDraw(__FX_CURTAIN, 0, i * 0.15 - 0.16, 0.6 - i * 0.6, 3.4, 1.92, i * 6 - 6, c, 0.73, 3, i * 1.5)
            Next
        Case 22  ' Plasma
            __FxDraw(__FX_FLUID, 0, 0, 0, 2.22, 2.22, 0, c, 1.1)
        Case 23  ' Nebula
            __FxDraw(__FX_CLOUD, 0, 0, 0, 3.33, 2.6, 18, c, 0.87)
            __FxDraw(__FX_SWIRL, 0.07, 0, 0, 2.65, 1.52, -25, b, 0.6)
        Case 24
            __FxDraw(__FX_RIPPLE, 0, 0, 0, 2.55, 1.96, 0, c, 1)
        Case 25
            __FxDraw(__FX_RAYS, 0, 0, 0, 2.65, 2.65, 10 * t, c, 1)
            __FxDraw(__FX_FLARE, 0, 0, 0, 3.2, 1.6, 0, b, 1)
        Case 26
            __FxDraw(__FX_SWIRL, 0, 0, 0, 2.35, 2.35, 0, c, 1)
        Case 27
            __FxDraw(__FX_GRID, 0, 0.05, 0, 1.7, 1.9, 0, c, 1)
            __FxDraw(__FX_FLARE, 0, -0.79, 0, 2.23, 0.36, 0, b, 1)
        Case 28
            __FxDraw(__FX_SNOW, 0, 0, 0, 1.98, 1.98, 13 * t, c, 0.84)
        Case 29
            __FxDraw(__FX_SMOKE, 0, -0.3, 0, 2.36, 1.3, 0, c, 0.48)
        Case 30
            __FxDraw(__FX_RAYS, 0, 0, 0, 2.9, 2.9, -6 * t, c, 0.75)
            __FxDraw(__FX_GATE, 0, 0, 0, 1.72, 1.72, 0, c, 1)
            __FxDraw(__FX_FLARE, 0.6 * __FxWave(t * 0.075), 0.6 * __FxWave(t * 0.075 + 0.25), 0, 1.03, 0.57, 0, b, 1)
        Case 34, 44
            __FxDraw(__FX_RIPPLE, 0, -0.87, 0, 2.8, 2.8, 0, c, 0.86, 2)
            If id = 44 Then __FxDraw(__FX_SMOKE, 0, 0, 0, 1.85, 2.44, 0, c, 0.45, 3)
        Case 36
            For i = 0 To 8
                u = i / 8.0
                r = 0.22 + u * u * 1.86
                __FxDraw(__FX_SWIRL, 0.16 * __FxWave(t * 0.35 + u), 1.8 * u - 0.86, 0, r, r, 160 * t, c, 0.57, 2, u)
                __FxDraw(__FX_SMOKE, 0.16 * __FxWave(t * 0.35 + u), 1.8 * u - 0.86, 0, r, 0.76, 0, c, 0.44, 1, u)
            Next
        Case 37
            __FxDraw(__FX_BEAM, 0, 0, 0, 0.79, 3.8, 0, c, 1.5)
            __FxDraw(__FX_SIGIL, 0, -0.78, 0, 2.15, 2.15, -45 * t, c, 1, 2)
            __FxDraw(__FX_FLARE, 0, -0.76, 0, 2.4, 0.9, 0, b, 1.1)
        Case 38
            __FxDraw(__FX_FLAME, 0, 0, 0, 1.22, 2.7, 180, c, 1.2)
            __FxDraw(__FX_RING, 0, 0.79, 0, 0.81, 0.81, 0, b, 1, 2)
        Case 40, 46
            __FxDraw(__FX_SWIRL, 0, 0, 0, 2.7, 2.7, -t * 12, c, 0.85, 2)
            If id = 40 Then
                __FxDraw(__FX_GLOW, 0, 0, 0, 0.95, 0.95, 0, b, 1.35)
            Else
                __FxDraw(__FX_GATE, 0, 0, 0, 1.26, 1.26, 0, c, 1)
                __FxDraw(__FX_FLARE, 0, 0, 0, 3.4, 0.28, 0, b, 0.85, 2)
            End If
        Case 42, 47
            r = 1.88 + 0.067 * pulse
            __FxDraw(__FX_HEX, 0, 0, 0, r, r, t * 21, c, 0.91, 4)
            If id = 42 Then
                __FxDraw(__FX_FLUID, 0, 0, 0, 1.12, 1.12, -t * 76, b, 1, 4)
                __FxDraw(__FX_RING, 0, 0, 0, 2.67, 2.67, 0, c, 0.92, 2)
            End If
        Case 48, 49
            __FxDraw(__FX_CLOUD, 0, -0.62, 0, 2.41, 2.41, t * 8, c, 0.85, 2)
            If id = 49 Then __FxDraw(__FX_FLAME, 0, -0.4, 0, 1.36, 1.54, 0, c, 1.26)
        Case 50
            For i = 0 To 11
                u = __FxFrac(t * 0.36 + i / 12.0)
                r = 0.51 + u * u * 1.91
                __FxDraw(__FX_RING, 0.28 * __FxWave(u + t / 6), 0.18 * __FxWave(u), 3 * u - 1.6, r, r, 0, c, u * (1 - u) * 3.7, 3)
            Next
    End Select
End Sub

' Particle trajectories use normalized birth times, with each particle always
' consuming the same four draws. Raising density keeps the original paths.
Private Sub __FxMotes(id As Integer)
    Dim n As Integer = 44
    Select Case id
        Case 3, 5, 6, 8, 10, 14, 15, 20, 28, 29, 35, 38, 42, 48
            n = 20
        Case 11, 12, 31, 32, 34, 36, 44, 49
            n = 84
        Case 4, 7, 40, 43, 46, 50
            n = 136
        Case 22, 24, 27, 30, 45
            n = 12
    End Select
    Dim t As Double = __fxTime
    Dim p As Double = t / 1.5
    Dim i, j, kind, ink, plane As Integer
    Dim a, b, d, e, u, v, r, w, h, x, y, z, turn, strength, az, el As Double
    For i = 1 To CInt(n * __fxDensity)
        a = __FxRandom()
        b = __FxRandom()
        d = __FxRandom()
        e = __FxRandom()
        u = __FxFrac(a + t * (0.32 + e * 0.26))
        v = 4 * u * (1 - u)
        x = b * 2 - 1
        y = u * 2 - 1
        z = d * 2 - 1
        w = 0.04 + e * 0.13
        h = w
        turn = 0
        strength = v
        plane = 1
        kind = __FX_GLOW
        ink = __fxColor
        If i Mod 4 = 0 Then ink = __fxLight
        Select Case id
            Case 1, 38
                x = x * (0.31 + u * 0.15) + 0.1 * __FxWave(t * 0.85 + d + u * 0.3)
                y = -0.62 + 1.93 * u
                z = z * 0.35
                h = 0.05 + e * 0.13
                w = h * 0.23
                kind = __FX_SHARD
                turn = __FxWave(t * 0.64 + a) * 28
                If id = 38 Then
                    y = -y
                    w = w * 0.6
                    h = h * 2.7
                End If
            Case 2, 20, 23, 25, 28, 30, 41
                r = Sqr(d)
                az = b + t * 0.042
                If id = 30 OrElse id = 25 Then r = 0.71 + d * 0.58
                x = r * __FxWave(az)
                y = r * __FxWave(az + 0.25)
                z = 2 * a - 1
                kind = __FX_STAR
                turn = 60 * t + 90 * a
                w = (0.06 + e * 0.33) * v * v
                If id = 20 Then
                    x = x + 0.16 * __FxWave(t * 0.33 + a)
                    y = y + 0.13 * __FxWave(t * 0.19 + d)
                    kind = __FX_GLOW
                    __FxDraw(kind, x, y, z, w, w, 0, ink, v * 0.45)
                    w = w * 0.23
                ElseIf id = 28 Then
                    kind = __FX_SNOW
                    w = w * 0.53
                ElseIf id <> 2 Then
                    w = w * 0.39
                End If
                h = w
            Case 3, 17, 18, 37
                x = x * u * 0.54
                y = -1.05 + u * (1 - u) * 1.65
                z = z * u * 0.48
                turn = x * 120
                If id = 17 OrElse id = 18 Then
                    y = x
                    x = 1.03 - u * e * 0.68
                    If id = 18 Then
                        x = -0.45 + p * (1.3 + b)
                        y = (d - 0.5) * p * 1.45
                        strength = (1 - p) * (1 - p)
                    End If
                    turn = 90 + y * 100
                End If
                If id = 37 Then y = y + 0.28
                kind = __FX_SHARD
                w = 0.014
                h = 0.14 * e
            Case 4, 7, 33, 43
                az = a
                r = (1 - (1 - p) * (1 - p)) * (0.39 + 1.27 * b)
                el = 1
                z = 0
                If __fxSpatial Then
                    z = 2 * d - 1
                    el = Sqr(1 - z * z)
                    z = z * r
                End If
                x = r * __FxWave(az) * el
                y = r * __FxWave(az + 0.25) * el
                If id <> 43 Then y = y - p * p * 0.73
                kind = __FX_SHARD
                w = 0.014 + e * 0.031
                h = (0.12 + 0.36 * e) * (1 - p)
                strength = (1 - p) * (1 - p) * 1.45
                turn = az * 360
                If id = 7 Then
                    For j = 1 To 4
                        u = 1 - 0.034 * j
                        __FxDraw(__FX_GLOW, x * u, y * u, z * u, w, w, 0, ink, strength * 0.57)
                    Next
                    w = w * 2.8
                    h = w
                    kind = __FX_STAR
                ElseIf id = 33 Then
                    kind = __FX_ICE
                    turn = turn + 260 * p
                    w = w * 2.7
                ElseIf i Mod 6 = 1 Then
                    kind = __FX_SMOKE
                    h = (0.33 + 0.73 * p) * (0.54 + d)
                    w = h
                    strength = strength * 0.41
                End If
            Case 5, 8, 9, 10, 26, 35, 36, 40, 42, 46, 47, 50
                az = b + t * 0.13
                r = 0.52 + 0.41 * d
                y = 0.98 * u
                If id = 36 Then
                    az = b + 1.2 * u + t * 0.59
                    r = 0.09 + 0.88 * u * u
                    y = 1.91 * u - 0.85
                ElseIf id = 40 OrElse id = 46 OrElse id = 26 Then
                    r = 1.26 * Sqr(a)
                    If id <> 40 Then r = 0.25 + 0.98 * (1 - u)
                    az = t * 0.16 + r * 0.73 + (i Mod 3) / 3.0 + 0.1 * d
                    y = (b - 0.5) * 0.24
                    w = w * 0.48
                    h = w
                ElseIf id = 9 Then
                    r = (1.14 + e * 0.46) * p * (2 - p)
                    y = p * (1 - p) * e * 0.63
                    strength = (1 - p) * (1 - p)
                ElseIf id = 42 OrElse id = 47 Then
                    y = 2 * a - 1
                    r = Sqr(1 - y * y)
                End If
                x = r * __FxWave(az)
                z = r * __FxWave(az + 0.25)
                If Not __fxSpatial Then y = z
                If id = 8 OrElse id = 50 Then
                    y = z
                    z = d * 0.34 - 0.17
                    If id = 50 Then
                        z = u * 3 - 1.6
                        x = x * u
                        y = y * u
                    End If
                End If
                If id = 10 Then
                    kind = __FX_CROSS
                    y = u * 1.72 - 0.78
                ElseIf id = 35 Then
                    y = __FxWave(az * 2 + t * 0.27) * 0.65
                    __FxDraw(__FX_GLOW, x, y, z, 0.52, 0.52, 0, ink, 0.44 * v)
                    kind = __FX_STAR
                ElseIf id = 5 OrElse id = 8 Then
                    kind = __FX_STAR
                    turn = az * 360
                End If
            Case 6, 29
                x = x * 0.35 + __FxWave(u * 0.5 + t * 0.15) * 0.21
                z = z * 0.37
                w = 0.58 + u * 0.86
                h = w
                turn = a * 360 + t * 18
                kind = __FX_SMOKE
                strength = v * 0.23
                If id = 29 Then
                    kind = __FX_BUBBLE
                    w = 0.09 + b * 0.25
                    h = w
                    strength = v
                End If
            Case 11, 31, 44
                y = -y
                w = 0.021
                h = e * 0.36 + 0.19
                turn = 14
                kind = __FX_SHARD
                If id = 31 Then
                    w = w * 3
                    h = h * 2
                    turn = 37
                    x = x + y * 0.73
                ElseIf id = 44 Then
                    turn = 0
                    x = x * 0.75
                    z = z * 0.17
                    If i Mod 3 = 0 Then
                        kind = __FX_SMOKE
                        y = -0.81 + e * 0.2
                        w = 0.44
                        h = w
                        strength = v * 0.42
                    End If
                Else
                    x = x + y * 0.25
                End If
            Case 12, 13, 14, 15, 21, 32
                x = x + 0.12 * __FxWave(a + t * 0.26)
                turn = 360 * a + t * 59
                kind = __FX_SNOW
                w = w * 0.64
                y = -y
                If id = 32 Then x = x + y * 0.61
                If id = 13 Then
                    kind = __FX_LEAF
                    turn = turn * 3
                    If i Mod 3 = 0 Then ink = &H36FAD5
                    If i Mod 3 = 1 Then ink = &HFFCB43
                ElseIf id = 14 OrElse id = 15 Then
                    kind = __FX_BUBBLE
                    turn = 0
                    y = -y
                    w = w * 2.57
                    If id = 15 Then kind = __FX_HEART
                ElseIf id = 21 Then
                    kind = __FX_STAR
                    w = w * 0.61
                End If
                h = w
            Case 16
                turn = a * 360
                x = (0.79 + p * d) * __FxWave(a)
                y = (0.48 + p * b) * __FxWave(a + 0.25)
                kind = __FX_SHARD
                w = 0.02
                strength = (1 - p) * (1 - p)
            Case 19, 39
                x = 0.63 - 1.97 * u
                y = -0.28 + 0.83 * u + (b - 0.5) * u
                z = z * u * 0.57
                turn = 114
                w = 0.027
                kind = __FX_SHARD
            Case 22, 24, 27
                kind = __FX_RING
                w = u * 0.48
                h = w
                If id = 24 Then
                    y = d - 0.5
                    h = w * 0.41
                End If
                strength = v * 0.49
            Case 34, 49
                r = u * (0.23 + b * 0.74)
                x = r * __FxWave(a)
                z = r * __FxWave(a + 0.25)
                y = -0.8 + u * (1 - u) * (4.22 + d * 3.29)
                w = 0.035 + e * 0.065
                h = w
                If id = 49 Then
                    kind = __FX_STONE
                    w = w * 1.65
                    h = w
                    plane = 4
                End If
            Case 45
                kind = __FX_BEAM
                h = 1.57 + d
                x = __FxWave(a)
                y = 0
                z = __FxWave(a + 0.25)
                w = 0.27 + b * 0.21
            Case 48
                kind = __FX_ICE
                x = 0.63 * __FxWave(a)
                z = 0.63 * __FxWave(a + 0.25)
                h = (1.18 + e * 0.86) * (0.97 + 0.03 * __FxWave(t * 0.27 + a))
                w = 0.28 + 0.21 * b
                y = h * 0.36 - 0.62
                turn = 360 * b
                plane = 3
        End Select
        __FxDraw(kind, x, y, z, w, h, turn, ink, strength, plane, a * 8)
    Next
End Sub
