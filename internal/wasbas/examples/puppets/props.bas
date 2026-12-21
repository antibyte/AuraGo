' props.bas - what stands on the boards: a barrel and a coil of rope, the mast stump with its swinging lantern, the
' treasure chest that rises through a trap door (hinged lid, gold, steam, sparkles and a light shaft) and the rain
' of marshmallows.
Import util
Import lights

Public Const CHX = 0.5
Public Const CHZ = 1.3
Public Const NMALL = 36
Public Dim lantern, shaft, steam, sparks As Integer
Dim chestP, lid, leafL, leafR, hoard As Integer
Dim lGlass, lFlame, mall(NMALL - 1) As Integer
Dim mX(NMALL - 1), mZ(NMALL - 1), mD(NMALL - 1), mS(NMALL - 1), mA(NMALL - 1) As Double
Dim lastChest As Double = -1
Dim wood As Integer = RGB(128, 82, 46)
Dim brass As Integer = RGB(214, 164, 70)

' BuildProps builds barrel, rope, mast and lantern, chest with trap door, and the marshmallows.
Public Sub BuildProps()
    Dim i, e As Integer
    e = Mk(KCYL, 0, -2.75, 0.43, 0.55, 0.66, 0.86, 0.66, wood, 0, 0.7)
    For i = 0 To 2
        e = Mk(KCYL, 0, -2.75, 0.14 + i * 0.29, 0.55, 0.69, 0.05, 0.69, RGB(40, 36, 34), 0.8, 0.45)
    Next
    e = Mk(KCYL, 0, -2.75, 0.865, 0.55, 0.6, 0.02, 0.6, RGB(96, 60, 34), 0, 0.8)
    e = Mk(KCYL, 0, -2.2, 0.22, 0.95, 0.4, 0.44, 0.4, wood, 0, 0.7)
    e = Mk(KCYL, 0, -2.2, 0.445, 0.95, 0.36, 0.02, 0.36, RGB(96, 60, 34), 0, 0.8)
    For i = 0 To 3
        e = Mk(KTORUS, 0, 2.62, 0.06 + i * 0.1, 0.95, 0.7 - i * 0.03, 0.7 - i * 0.03, 0.7 - i * 0.03, RGB(196, 164, 104), 0, 0.95)
        RotateEntity e, 90, i * 40, 0
        EntityShadow e, False, True
    Next
    BuildMast
    BuildChest
    For i = 0 To NMALL - 1
        mX(i) = -3.0 + Frac01() * 6.0
        mZ(i) = -1.4 + Frac01() * 3.6
        mD(i) = Frac01() * 3.4
        mS(i) = 0.7 + Frac01() * 0.5
        mA(i) = Frac01() * 360
        mall(i) = Mk(KCYL, 0, mX(i), 6, mZ(i), 0.13, 0.17, 0.13, Mix(RGB(252, 248, 244), RGB(255, 200, 220), Frac01()), 0, 0.85)
        Glow mall(i), RGB(255, 235, 240), 0.35
        HideEntity mall(i)
    Next
End Sub

' BuildMast makes the mast stump with its boom and the hanging lantern: brass cap, glass, a bright flame, a ring.
Sub BuildMast()
    Dim e, boom As Integer
    e = Mk(KCYL, 0, 1.9, 1.3, -0.3, 0.26, 2.6, 0.26, wood, 0, 0.75)
    e = Mk(KCYL, 0, 1.9, 0.08, -0.3, 0.36, 0.16, 0.36, RGB(86, 54, 30), 0, 0.8)
    e = Mk(KCYL, 0, 1.9, 2.62, -0.3, 0.3, 0.07, 0.3, brass, 1, 0.35)
    boom = Mk(KCYL, 0, 1.42, 2.45, -0.3, 0.11, 1.1, 0.11, wood, 0, 0.75)
    RotateEntity boom, 0, 0, 90
    lantern = Pivot(0, 0.9, 2.4, -0.3)
    e = Mk(KCYL, lantern, 0, -0.14, 0, 0.02, 0.28, 0.02, brass, 1, 0.4)
    e = Mk(KCONE, lantern, 0, -0.34, 0, 0.28, 0.16, 0.28, brass, 1, 0.35)
    lGlass = Mk(KCYL, lantern, 0, -0.55, 0, 0.2, 0.3, 0.2, RGB(255, 214, 140), 0, 0.2)
    EntityAlpha lGlass, 0.85
    lFlame = Mk(KSPHERE, lantern, 0, -0.55, 0, 0.1, 0.16, 0.1, RGB(255, 246, 210), 0, 0.5)
    e = Mk(KCYL, lantern, 0, -0.72, 0, 0.24, 0.04, 0.24, brass, 1, 0.35)
    e = Mk(KTORUS, lantern, 0, -0.12, 0, 0.12, 0.12, 0.12, brass, 1, 0.35)
    SetLantern 1, 0
End Sub

' SetLantern sets the lantern's brightness (0-1) with a flicker at time t.
Public Sub SetLantern(v As Double, t As Double)
    Dim f As Double = v * (0.9 + 0.1 * Sin(t * 23) * Sin(t * 7.3))
    Glow lGlass, RGB(255, 190, 100), 2.0 * f
    Glow lFlame, RGB(255, 240, 200), 3.6 * f
    lamp = f
End Sub

' SwingLantern swings the lantern in the wind (amount 0-1) and puts the lantern light at the glass.
Public Sub SwingLantern(t As Double, amount As Double)
    RotateEntity lantern, 3 * amount * Sin(t * 1.9), 0, (3 + 15 * amount) * Sin(t * (1.5 + amount))
    PositionEntity lampL, EntityX(lGlass, True), EntityY(lGlass, True), EntityZ(lGlass, True) + 0.15, True
End Sub

' BuildChest makes the trap door (a dark pit and two leaves), the chest with strapped body, round lid, gold hoard,
' the light shaft and the steam and spark emitters. It sits below the floor until ChestRise.
Sub BuildChest()
    Dim e As Integer
    e = Mk(KCUBE, 0, CHX, 0.008, CHZ, 1.3, 0.012, 0.98, RGB(3, 2, 2), 0, 1)
    EntityShadow e, False, True
    leafL = Pivot(0, CHX - 0.58, 0.03, CHZ)
    e = Mk(KCUBE, leafL, 0.29, 0, 0, 0.56, 0.05, 0.84, RGB(104, 66, 38), 0.1, 0.4)
    e = Mk(KCUBE, leafL, 0.29, 0.03, 0, 0.5, 0.012, 0.06, brass, 1, 0.3)
    leafR = Pivot(0, CHX + 0.58, 0.03, CHZ)
    e = Mk(KCUBE, leafR, -0.29, 0, 0, 0.56, 0.05, 0.84, RGB(104, 66, 38), 0.1, 0.4)
    e = Mk(KCUBE, leafR, -0.29, 0.03, 0, 0.5, 0.012, 0.06, brass, 1, 0.3)
    chestP = Pivot(0, CHX, -0.8, CHZ)
    e = Mk(KCUBE, chestP, 0, 0.22, 0, 0.8, 0.44, 0.5, RGB(112, 66, 34), 0.05, 0.6)
    e = Mk(KCUBE, chestP, -0.26, 0.22, 0, 0.07, 0.45, 0.52, brass, 1, 0.3)
    e = Mk(KCUBE, chestP, 0.26, 0.22, 0, 0.07, 0.45, 0.52, brass, 1, 0.3)
    hoard = Mk(KSPHERE, chestP, 0, 0.4, 0, 0.7, 0.18, 0.4, RGB(255, 190, 60), 1, 0.3)
    lid = Pivot(chestP, 0, 0.44, -0.25)
    e = Mk(KCYL, lid, 0, 0, 0.25, 0.5, 0.8, 0.5, RGB(124, 74, 38), 0.05, 0.6)
    RotateEntity e, 0, 0, 90
    e = Mk(KCUBE, lid, -0.26, 0.02, 0.25, 0.07, 0.52, 0.52, brass, 1, 0.3)
    e = Mk(KCUBE, lid, 0.26, 0.02, 0.25, 0.07, 0.52, 0.52, brass, 1, 0.3)
    e = Mk(KCUBE, lid, 0, 0.0, 0.52, 0.12, 0.14, 0.04, RGB(255, 210, 90), 1, 0.25)
    shaft = Mk(KCONE, 0, CHX, 1.62, CHZ - 0.1, 1.3, 2.6, 1.3, RGB(255, 210, 120), 0, 1)
    RotateEntity shaft, 180, 0, 0
    EntityAlpha shaft, 0.0
    EntityShadow shaft, False, False
    steam = CreateEmitter(300)
    PositionEntity steam, CHX, 0.5, CHZ
    EmitterRate steam, 0, 3.2
    EmitterMotion steam, 0.3, 28, 0, 0.35, 0
    EmitterLook steam, RGB(224, 204, 176), RGB(110, 108, 124), 0.14, 0.5
    sparks = CreateEmitter(300)
    PositionEntity sparks, CHX, 0.55, CHZ
    EmitterRate sparks, 0, 1.6
    EmitterMotion sparks, 1.7, 55, 0, -2.4, 0
    EmitterLook sparks, RGB(255, 220, 110), RGB(255, 140, 30), 0.05, 0.015
    ChestAct 0
End Sub

' ChestAct sets the whole chest act by its progress p (0 closed below the floor, 1 open and glowing): the leaves
' swing up, the chest rises, the lid opens, then gold, light and steam come.
Public Sub ChestAct(p As Double)
    Dim a, b, c As Double
    If p = lastChest Then Exit Sub
    lastChest = p
    a = Ease(p / 0.25)
    b = EaseOut((p - 0.2) / 0.35)
    c = EaseBack((p - 0.55) / 0.3)
    RotateEntity leafL, 0, 0, 100 * a
    RotateEntity leafR, 0, 0, -100 * a
    PositionEntity chestP, CHX, -0.8 + 0.8 * b, CHZ
    RotateEntity lid, -112 * Min(1.15, c), 0, 0
    chestGlow = Ease((p - 0.6) / 0.3)
    Glow hoard, RGB(255, 170, 50), 0.7 * chestGlow
    PositionEntity chestL, CHX, 1.2, CHZ + 0.55
    EntityAlpha shaft, 0.045 * chestGlow
    Glow shaft, RGB(255, 196, 96), 0.5 * chestGlow
    If p > 0.6 Then
        EmitterRate steam, 11, 3.2
        EmitterRate sparks, 14, 1.6
    Else
        EmitterRate steam, 0, 3.2
        EmitterRate sparks, 0, 1.6
    End If
End Sub

' Marshmallows lets them fall softly from the top, each after its delay, tumbling; t is the seconds since the rain
' began (negative hides them all).
Public Sub Marshmallows(t As Double)
    Dim i As Integer
    Dim tt, y As Double
    For i = 0 To NMALL - 1
        tt = t - mD(i)
        If t < 0 OrElse tt < 0 Then
            HideEntity mall(i)
        ElseIf tt < 4.2 Then
            ShowEntity mall(i)
            y = Max(0.1, 4.5 - mS(i) * tt * (1.1 + 0.2 * tt))
            If y < 0.12 Then y = 0.1 + 0.05 * Abs(Sin((tt - 3.0) * 6)) * Max(0.0, 0.5 - (tt - 3.0) * 0.2)
            PositionEntity mall(i), mX(i) + 0.15 * Sin(tt * 1.7 + i), y, mZ(i)
            RotateEntity mall(i), mA(i) + tt * 40 * mS(i), mA(i) * 2, mA(i) + tt * 70
        End If
    Next
End Sub
