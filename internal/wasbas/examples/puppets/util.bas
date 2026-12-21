' util.bas - small helpers of the demo: the own LCG (no Rnd), easing and mixing, and the builders that make a
' primitive, put it under a parent and give it its colour and material in one call.

Public Const PI = 3.14159265
Public Const KCUBE = 0
Public Const KSPHERE = 1
Public Const KCYL = 2
Public Const KCONE = 3
Public Const KTORUS = 4
Public Const KRING = 5
Public Dim frm As Integer
Dim rng As Integer = 5813

' NextRandom is the demo's own LCG: 0 .. span - 1.
Public Function NextRandom(span As Integer) As Integer
    rng = rng * 1103515245 + 12345
    Return ((rng \ 65536) And 32767) Mod span
End Function

' Frac01 is a random Double from 0 to 1.
Public Function Frac01() As Double
    Return NextRandom(10000) / 9999.0
End Function

' Ease is smoothstep on u clamped to 0..1.
Public Function Ease(u As Double) As Double
    Dim v As Double = Max(0.0, Min(1.0, u))
    Return v * v * (3 - 2 * v)
End Function

' EaseOut starts fast and settles (a quadratic out), EaseBack overshoots a little and settles.
Public Function EaseOut(u As Double) As Double
    Dim v As Double = Max(0.0, Min(1.0, u))
    Return 1 - (1 - v) * (1 - v)
End Function

Public Function EaseBack(u As Double) As Double
    Dim v As Double = Max(0.0, Min(1.0, u)) - 1
    Return 1 + v * v * (2.7 * v + 1.7)
End Function

Public Function Clamp01(v As Double) As Double
    Return Max(0.0, Min(1.0, v))
End Function

Public Function Lerp(a As Double, b As Double, u As Double) As Double
    Return a + (b - a) * u
End Function

' Approach moves cur toward target with a time constant of 1 / k seconds, frame-rate independent.
Public Function Approach(cur As Double, target As Double, k As Double, dt As Double) As Double
    Return cur + (target - cur) * (1 - Exp(-k * dt))
End Function

' Mix blends two colours (u = 0 gives a, u = 1 gives b).
Public Function Mix(a As Integer, b As Integer, u As Double) As Integer
    Dim v As Double = Clamp01(u)
    Dim r As Integer = CInt(((a \ 65536) And 255) * (1 - v) + ((b \ 65536) And 255) * v)
    Dim g As Integer = CInt(((a \ 256) And 255) * (1 - v) + ((b \ 256) And 255) * v)
    Dim k As Integer = CInt((a And 255) * (1 - v) + (b And 255) * v)
    Return RGB(r, g, k)
End Function

' Pivot makes an empty node under a parent (0 = the world) at a local position.
Public Function Pivot(parent As Integer, x As Double, y As Double, z As Double) As Integer
    Dim e As Integer = CreatePivot()
    If parent <> 0 Then EntityParent e, parent, False
    PositionEntity e, x, y, z
    Return e
End Function

' Mk makes a primitive of the kind k under a parent at a local position with local scale and a PBR look.
Public Function Mk(k As Integer, parent As Integer, x As Double, y As Double, z As Double, sx As Double, sy As Double, sz As Double, c As Integer, metal As Double, rough As Double) As Integer
    Dim e As Integer
    If k = KCUBE Then
        e = CreateCube()
    ElseIf k = KSPHERE Then
        e = CreateSphere(16)
    ElseIf k = KCYL Then
        e = CreateCylinder(16)
    ElseIf k = KCONE Then
        e = CreateCone(16)
    ElseIf k = KTORUS Then
        e = CreateTorus(0.2, 20)
    Else
        e = CreateTorus(0.07, 28)
    End If
    If parent <> 0 Then EntityParent e, parent, False
    PositionEntity e, x, y, z
    ScaleEntity e, sx, sy, sz
    EntityColor e, c
    EntityPBR e, metal, rough
    Return e
End Function

' Tiny switches off the shadow cast of small details (they still receive).
Public Sub Tiny(e As Integer)
    EntityShadow e, False, True
End Sub

' Glow sets an emissive colour at an intensity.
Public Sub Glow(e As Integer, c As Integer, k As Double)
    EntityEmissive e, c, k
End Sub

' MakeRod makes a thin cylinder on a holder pivot; LookAt turns the pivot's -Z axis to the target, so the rod lies on -Z.
Public Function MakeRod(r As Double, c As Integer) As Integer
    Dim p As Integer = CreatePivot()
    Dim e As Integer = CreateCylinder(6)
    EntityParent e, p, False
    RotateEntity e, 90, 0, 0
    PositionEntity e, 0, 0, -0.5
    ScaleEntity e, r, 1, r
    EntityColor e, c
    EntityPBR e, 0.2, 0.6
    EntityEmissive e, c, 0.5
    EntityShadow e, False, False
    Return p
End Function

' AimRod puts the holder at (x1, y1, z1), turns it toward (x2, y2, z2) and sets its length.
Public Sub AimRod(p As Integer, x1 As Double, y1 As Double, z1 As Double, x2 As Double, y2 As Double, z2 As Double)
    Dim dx As Double = x2 - x1
    Dim dy As Double = y2 - y1
    Dim dz As Double = z2 - z1
    PositionEntity p, x1, y1, z1
    LookAt p, x2, y2, z2
    ScaleEntity p, 1, 1, Sqr(dx * dx + dy * dy + dz * dz)
End Sub
