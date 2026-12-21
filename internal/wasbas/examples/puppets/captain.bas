' captain.bas - Captain Brinewhistle: a marionette of primitives with a navy coat, gold buttons and epaulettes, a round
' head with a white beard and moustache, a hinged jaw, eyes with lids, bushy brows, a captain's cap, a brass telescope
' and five strings up to a control bar. The jaw follows the speech level; the rest breathes, blinks, nods and gestures.
Import util

Public Const CAPX = -1.35
Public Const CAPZ = 0.55
Public Const CAPS = 1.0
Public Dim cap, capHead As Integer
Public Dim capGest As Integer
Dim cBody, cJaw, cMous, cBrowL, cBrowR, lidL, lidR, eyeL, eyeR, cHat As Integer
Dim shL, shR, elL, elR As Integer
Dim strBar, cord(4) As Integer
Dim skin As Integer = RGB(238, 190, 154)
Dim navy As Integer = RGB(26, 40, 94)
Dim gold As Integer = RGB(236, 180, 76)
Dim white As Integer = RGB(244, 242, 236)
Public Dim mouth As Double
Dim blinkAt, blinkT, bowV, nodV, lookV, gT, aShL(2), aShR(2), aElL, aElR As Double
Dim angL(3), angR(3) As Double
Dim strTick, lastGest As Integer

' BuildCaptain builds the whole puppet at its place on the stage; strings are made last.
Public Sub BuildCaptain()
    Dim i, e, sgn As Integer
    Dim bx, by As Double
    cap = Pivot(0, CAPX, 0, CAPZ)
    ScaleEntity cap, CAPS, CAPS, CAPS
    For sgn = -1 To 1 Step 2
        e = Mk(KCYL, cap, sgn * 0.13, 0.14, 0, 0.19, 0.28, 0.19, RGB(22, 18, 18), 0.2, 0.3)
        e = Mk(KSPHERE, cap, sgn * 0.13, 0.07, 0.07, 0.19, 0.13, 0.28, RGB(22, 18, 18), 0.2, 0.3)
        e = Mk(KCYL, cap, sgn * 0.13, 0.4, 0, 0.17, 0.32, 0.17, RGB(18, 26, 62), 0, 0.7)
    Next
    cBody = Pivot(cap, 0, 0.62, 0)
    e = Mk(KCONE, cBody, 0, -0.02, 0, 0.84, 0.84, 0.62, navy, 0, 0.6)
    e = Mk(KSPHERE, cBody, 0, 0.4, 0, 0.54, 0.66, 0.42, navy, 0, 0.6)
    e = Mk(KCYL, cBody, 0, -0.38, 0, 0.8, 0.035, 0.6, gold, 1, 0.3)
    Tiny e
    e = Mk(KCUBE, cBody, 0, 0.16, 0.2, 0.5, 0.07, 0.07, RGB(30, 22, 18), 0.3, 0.4)
    e = Mk(KCUBE, cBody, 0, 0.16, 0.235, 0.1, 0.075, 0.03, gold, 1, 0.25)
    e = Mk(KCONE, cBody, 0, 0.66, 0.15, 0.22, 0.22, 0.12, white, 0, 0.8)
    RotateEntity e, 180, 0, 0
    For i = 0 To 3
        by = 0.28 + i * 0.13
        For sgn = -1 To 1 Step 2
            bx = sgn * 0.08
            e = Mk(KSPHERE, cBody, bx, by, 0.2 * Sqr(Max(0.1, 1 - (bx / 0.27) * (bx / 0.27) - ((by - 0.4) / 0.33) * ((by - 0.4) / 0.33))) + 0.005, 0.05, 0.05, 0.03, gold, 1, 0.22)
            Tiny e
        Next
    Next
    BuildArms
    BuildHead
    BuildStrings
End Sub

' BuildArms makes both arms: epaulette with fringe, upper arm, elbow, forearm with gold cuff, round hand; the
' captain's right arm (left in the picture) is free, the other holds the brass telescope.
Sub BuildArms()
    Dim e, sgn, p, q As Integer
    For sgn = -1 To 1 Step 2
        p = Pivot(cBody, sgn * 0.3, 0.62, 0)
        e = Mk(KCYL, p, 0, 0.0, 0, 0.17, 0.04, 0.17, gold, 1, 0.3)
        e = Mk(KCYL, p, sgn * 0.02, -0.01, 0.07, 0.15, 0.045, 0.16, gold, 1, 0.3)
        e = Mk(KCYL, p, 0, -0.17, 0, 0.14, 0.32, 0.14, navy, 0, 0.6)
        e = Mk(KSPHERE, p, 0, -0.01, 0, 0.17, 0.15, 0.17, navy, 0, 0.6)
        q = Pivot(p, 0, -0.32, 0)
        e = Mk(KCYL, q, 0, -0.15, 0, 0.115, 0.3, 0.115, navy, 0, 0.6)
        e = Mk(KCYL, q, 0, -0.28, 0, 0.13, 0.04, 0.13, gold, 1, 0.3)
        e = Mk(KSPHERE, q, 0, -0.35, 0, 0.12, 0.12, 0.12, skin, 0, 0.5)
        If sgn < 0 Then
            shL = p
            elL = q
        Else
            shR = p
            elR = q
            e = Mk(KCYL, q, 0, -0.42, 0.14, 0.07, 0.4, 0.07, RGB(200, 150, 60), 1, 0.25)
            RotateEntity e, 90, 0, 0
            e = Mk(KCYL, q, 0, -0.42, 0.4, 0.09, 0.14, 0.09, RGB(160, 110, 40), 1, 0.3)
            RotateEntity e, 90, 0, 0
            e = Mk(KCYL, q, 0, -0.42, 0.48, 0.1, 0.02, 0.1, gold, 1, 0.2)
            RotateEntity e, 90, 0, 0
            e = Mk(KCYL, q, 0, -0.42, 0.485, 0.07, 0.01, 0.07, RGB(120, 190, 255), 0, 0.1)
            RotateEntity e, 90, 0, 0
            Glow e, RGB(120, 180, 255), 0.5
        End If
    Next
End Sub

' BuildHead makes the head with face, ears, nose, eyes with lids, brows, moustache, hinged jaw with beard and the cap.
Sub BuildHead()
    Dim e, sgn, eye, brow, lid As Integer
    capHead = Pivot(cBody, 0, 0.76, 0.02)
    e = Mk(KCYL, capHead, 0, 0.0, 0, 0.11, 0.1, 0.11, skin, 0, 0.5)
    e = Mk(KSPHERE, capHead, 0, 0.17, 0, 0.4, 0.42, 0.4, skin, 0, 0.5)
    e = Mk(KSPHERE, capHead, 0, 0.15, 0.2, 0.1, 0.09, 0.11, RGB(244, 160, 136), 0, 0.5)
    e = Mk(KSPHERE, capHead, 0, 0.065, 0.17, 0.17, 0.08, 0.06, RGB(70, 10, 16), 0, 0.6)
    For sgn = -1 To 1 Step 2
        e = Mk(KSPHERE, capHead, sgn * 0.2, 0.17, -0.01, 0.06, 0.1, 0.06, skin, 0, 0.5)
        e = Mk(KSPHERE, capHead, sgn * 0.185, 0.115, 0.1, 0.1, 0.12, 0.1, RGB(244, 170, 146), 0, 0.5)
        Tiny e
        eye = Pivot(capHead, sgn * 0.085, 0.21, 0.172)
        e = Mk(KSPHERE, eye, 0, 0, 0, 0.1, 0.1, 0.1, RGB(250, 250, 250), 0, 0.2)
        e = Mk(KSPHERE, eye, 0, 0, 0.045, 0.05, 0.05, 0.03, RGB(40, 90, 150), 0, 0.15)
        e = Mk(KSPHERE, eye, 0, 0, 0.058, 0.028, 0.028, 0.02, RGB(6, 6, 10), 0, 0.1)
        lid = Mk(KSPHERE, capHead, sgn * 0.085, 0.21, 0.176, 0.108, 0.002, 0.108, skin, 0, 0.5)
        brow = Pivot(capHead, sgn * 0.09, 0.28, 0.17)
        RotateEntity brow, 0, 0, sgn * 12
        e = Mk(KSPHERE, brow, 0, 0, 0, 0.15, 0.06, 0.08, white, 0, 0.95)
        e = Mk(KSPHERE, brow, sgn * 0.02, 0.025, 0.01, 0.1, 0.05, 0.06, white, 0, 0.95)
        If sgn < 0 Then
            eyeL = eye
            lidL = lid
            cBrowL = brow
        Else
            eyeR = eye
            lidR = lid
            cBrowR = brow
        End If
        e = Mk(KSPHERE, capHead, sgn * 0.17, 0.05, 0.06, 0.14, 0.3, 0.2, white, 0, 0.95)
        Tiny e
    Next
    cMous = Pivot(capHead, 0, 0.1, 0.19)
    For sgn = -1 To 1 Step 2
        e = Mk(KSPHERE, cMous, sgn * 0.09, 0, 0, 0.2, 0.075, 0.1, white, 0, 0.95)
        RotateEntity e, 0, 0, sgn * -14
        e = Mk(KSPHERE, cMous, sgn * 0.19, 0.03, -0.01, 0.075, 0.075, 0.075, white, 0, 0.95)
        Tiny e
    Next
    cJaw = Pivot(capHead, 0, 0.1, 0.0)
    e = Mk(KSPHERE, cJaw, 0, -0.06, 0.08, 0.3, 0.14, 0.26, skin, 0, 0.5)
    e = Mk(KSPHERE, cJaw, 0, -0.2, 0.09, 0.36, 0.42, 0.3, white, 0, 0.97)
    e = Mk(KSPHERE, cJaw, 0, -0.4, 0.1, 0.22, 0.22, 0.2, white, 0, 0.97)
    e = Mk(KSPHERE, cJaw, 0, -0.14, 0.17, 0.2, 0.1, 0.1, white, 0, 0.97)
    cHat = Pivot(capHead, 0, 0.34, 0.0)
    e = Mk(KCYL, cHat, 0, 0.0, 0, 0.44, 0.07, 0.42, RGB(20, 28, 70), 0, 0.5)
    e = Mk(KCYL, cHat, 0, 0.09, 0, 0.46, 0.1, 0.44, white, 0, 0.7)
    e = Mk(KCYL, cHat, 0, 0.145, 0, 0.42, 0.02, 0.4, white, 0, 0.7)
    e = Mk(KCYL, cHat, 0, 0.04, 0, 0.445, 0.02, 0.425, gold, 1, 0.3)
    Tiny e
    e = Mk(KSPHERE, cHat, 0, 0.0, 0.19, 0.36, 0.04, 0.26, RGB(12, 12, 16), 0.4, 0.15)
    RotateEntity e, 8, 0, 0
    e = Mk(KSPHERE, cHat, 0, 0.07, 0.22, 0.09, 0.09, 0.03, gold, 1, 0.25)
    e = Mk(KCUBE, cHat, 0, 0.07, 0.238, 0.012, 0.08, 0.01, RGB(110, 70, 20), 1, 0.4)
    e = Mk(KCUBE, cHat, 0, 0.08, 0.238, 0.055, 0.012, 0.01, RGB(110, 70, 20), 1, 0.4)
    ResetCaptain
End Sub

' BuildStrings makes the control bar high above and five strings (head, hands, shoulders); AimStrings re-aims them.
Sub BuildStrings()
    Dim i As Integer
    strBar = Pivot(0, CAPX, 7.0, CAPZ - 0.3)
    Tiny Mk(KCUBE, strBar, 0, 0, 0, 1.3, 0.08, 0.1, RGB(150, 100, 40), 0.1, 0.5)
    For i = 0 To 4
        cord(i) = MakeRod(0.024, RGB(246, 232, 196))
    Next
End Sub

' ResetCaptain puts the puppet in its rest pose.
Public Sub ResetCaptain()
    capGest = 0
    gT = 0
    bowV = 0
    blinkAt = 1.2
End Sub

' ArmTargets sets the shoulder (pitch, yaw, roll) and elbow angles the gesture g reaches for.
Sub ArmTargets(g As Integer)
    aShL(0) = 0: aShL(1) = 0: aShL(2) = -7: aElL = -6
    aShR(0) = 0: aShR(1) = 0: aShR(2) = 7: aElR = -8
    If g = 1 Then
        aShL(2) = -150 + 12 * Sin(gT * 7): aElL = -50 + 16 * Sin(gT * 7)
    ElseIf g = 2 Then
        aShL(0) = 0: aShL(1) = -40: aShL(2) = -88: aElL = 0
    ElseIf g = 3 Then
        aShL(0) = -55: aShL(1) = 25: aShL(2) = -30: aElL = -125
        aShR(2) = 14
    ElseIf g = 4 Then
        aShR(0) = -30: aShR(1) = 50: aShR(2) = 70: aElR = -10
        aShL(2) = -20: aElL = -30
    ElseIf g = 5 Then
        aShL(2) = -72: aElL = -20: aShR(2) = 72: aElR = -20
        aShL(0) = -18: aShR(0) = -18
    ElseIf g = 6 Then
        aShL(0) = -22: aShR(0) = -22: aElL = -14: aElR = -14
    End If
End Sub

' UpdateCaptain animates one frame: t time, lvl the speech level 0-1, bow 0-1, look the head turn -1..1 (toward the
' audience at 0), up the head lift. The jaw opens with a fast attack (40 ms) and a slow release (120 ms).
Public Sub UpdateCaptain(t As Double, dt As Double, lvl As Double, bow As Double, look As Double, up As Double)
    Dim k, jaw, blink, loud, sw As Double
    Dim cur As Double
    gT += dt
    If lvl > mouth Then k = 25 Else k = 8.3
    mouth = Approach(mouth, lvl, k, dt)
    bowV = Approach(bowV, bow, 5, dt)
    lookV = Approach(lookV, look, 3, dt)
    nodV = Approach(nodV, up, 4, dt)
    loud = Max(0.0, mouth - 0.45)
    jaw = 26 * mouth
    RotateEntity cJaw, jaw, 0, 0
    PositionEntity cMous, 0, 0.1 + 0.012 * mouth, 0.19
    If t > blinkAt Then
        blinkT = 0.15
        blinkAt = t + 1.6 + Frac01() * 3.2
        If Frac01() < 0.22 Then blinkAt = t + 0.3
    End If
    blink = 0
    If blinkT > 0 Then
        blinkT -= dt
        blink = Sin(Clamp01(blinkT / 0.15) * PI)
    End If
    ScaleEntity lidL, 0.108, 0.108 * blink + 0.002, 0.108
    ScaleEntity lidR, 0.108, 0.108 * blink + 0.002, 0.108
    PositionEntity cBrowL, -0.09, 0.28 + 0.045 * loud + 0.03 * nodV, 0.17
    PositionEntity cBrowR, 0.09, 0.28 + 0.045 * loud + 0.03 * nodV, 0.17
    sw = Sin(t * 0.8) * 1.8
    RotateEntity cap, 0, 6 * lookV, sw * 0.5 + 0.7 * Sin(t * 1.9)
    RotateEntity cBody, 38 * bowV + 1.2 * Sin(t * 1.7) + 2 * loud, 0, 0
    PositionEntity cBody, 0, 0.62 + 0.006 * Sin(t * 1.7), 0
    cur = 10 * lookV + 7 * Sin(t * 0.43) * (1 - Abs(lookV))
    RotateEntity capHead, -4 * nodV * 5 - 22 * bowV + 4 * loud + 2 * Sin(t * 0.7), cur, 2 * Sin(t * 0.55)
    RotateEntity cHat, 0, 0, 0
    If capGest <> lastGest OrElse capGest = 1 Then
        ArmTargets capGest
        lastGest = capGest
    End If
    ArmStep shL, elL, angL, aShL(0), aShL(1), aShL(2), aElL, dt
    ArmStep shR, elR, angR, aShR(0), aShR(1), aShR(2), aElR, dt
    strTick += 1
    If strTick Mod 3 = 0 Then AimStrings t
End Sub

' ArmStep eases an arm's four angles (pitch, yaw, roll, elbow) toward their targets and turns its two joints.
Sub ArmStep(sh As Integer, el As Integer, ang() As Double, p As Double, y As Double, r As Double, e As Double, dt As Double)
    If Abs(ang(0) - p) + Abs(ang(1) - y) + Abs(ang(2) - r) + Abs(ang(3) - e) < 0.03 Then Exit Sub
    ang(0) = Approach(ang(0), p, 7, dt)
    ang(1) = Approach(ang(1), y, 7, dt)
    ang(2) = Approach(ang(2), r, 7, dt)
    ang(3) = Approach(ang(3), e, 7, dt)
    RotateEntity sh, ang(0), ang(1), ang(2)
    RotateEntity el, ang(3), 0, 0
End Sub

' AimStrings hangs the five strings from the control bar (which sways a little) to the head top, the hands and the shoulders.
Sub AimStrings(t As Double)
    Dim bx As Double = CAPX + 0.18 * Sin(t * 0.55)
    PositionEntity strBar, bx, 7.0, CAPZ - 0.3
    RotateEntity strBar, 0, 8 * Sin(t * 0.5), 2 * Sin(t * 0.7)
    AimRod cord(0), bx, 7.0, CAPZ - 0.3, EntityX(capHead, True), EntityY(capHead, True) + 0.45 * CAPS, EntityZ(capHead, True)
    AimRod cord(1), bx - 0.6, 7.0, CAPZ - 0.3, EntityX(elL, True), EntityY(elL, True) - 0.3 * CAPS, EntityZ(elL, True)
    AimRod cord(2), bx + 0.6, 7.0, CAPZ - 0.3, EntityX(elR, True), EntityY(elR, True) - 0.3 * CAPS, EntityZ(elR, True)
    AimRod cord(3), bx - 0.3, 7.0, CAPZ - 0.3, EntityX(shL, True), EntityY(shL, True) + 0.04, EntityZ(shL, True)
    AimRod cord(4), bx + 0.3, 7.0, CAPZ - 0.3, EntityX(shR, True), EntityY(shR, True) + 0.04, EntityZ(shR, True)
End Sub
