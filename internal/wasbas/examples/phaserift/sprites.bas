' Phase Rift — sprites.bas: animated Sprite2D ship, SpritePath Bezier orbs, pixel hits, graze & 2D overlays.
Import state
Import entities
Import audio

Public Dim hero, reticle As Sprite2D
Dim haloSolar, haloVoid, haloCyan, orbImg As Integer
Dim orbs(9) As Sprite2D
Dim orbPath(9) As SpritePath
Dim orbActive(9) As Boolean
Dim orbGrazed(9) As Boolean
Dim orbPhase(9) As Integer
Dim trailPhase(19) As Integer
Dim trailX(19) As Double
Dim trailY(19) As Double
Dim orbNext As Integer

Function MakeShipSheet() As Integer
    Dim img As Integer = CreateImage(256, 48)
    Dim f, x, y, c As Integer
    Dim dx As Double
    For f = 0 To 3
        For y = 0 To 47
            For x = 0 To 63
                c = -1
                dx = x - 31.5
                If y >= 10 AndAlso y <= 39 AndAlso Abs(dx) < (y - 6) * 0.72 Then c = RGB(36, 62, 104)
                If y >= 14 AndAlso y <= 37 AndAlso Abs(dx) < (y - 11) * 0.56 Then c = RGB(96, 195, 240)
                If Abs(dx) < 5.2 - (36 - y) * 0.08 AndAlso y >= 6 AndAlso y <= 38 Then c = RGB(226, 246, 255)
                If y >= 22 AndAlso y <= 37 AndAlso Abs(Abs(dx) - (y - 10) * 0.62) < 1.5 Then c = RGB(255, 200, 75)
                If Abs(dx) < 3.0 AndAlso y >= 14 AndAlso y <= 25 Then c = RGB(14, 42, 76)
                If Abs(dx) < 1.6 AndAlso y >= 15 AndAlso y <= 22 Then c = RGB(110, 248, 255)
                If y > 37 AndAlso y < 44 + (f Mod 3) * 2 AndAlso Abs(dx) < 4.5 - (y - 37) * 0.45 Then
                    If (f + y) Mod 2 = 0 Then c = RGB(255, 235, 140) Else c = RGB(80, 235, 255)
                End If
                If c >= 0 Then SetPixel img, f * 64 + x, y, c
            Next
        Next
    Next
    SetFrames img, 64, 48
    Return img
End Function

Function MakeOrbSheet() As Integer
    Dim img As Integer = CreateImage(48, 24)
    Dim f, x, y, c As Integer
    Dim u, v, r As Double
    For f = 0 To 1
        For y = 0 To 23
            v = y - 11.5
            For x = 0 To 23
                u = x - 11.5
                r = Sqr(u * u + v * v)
                c = -1
                If f = 0 Then
                    If r <= 10.5 Then c = RGB(255, 165, 36)
                    If r <= 7.2 Then c = RGB(255, 230, 120)
                    If r <= 3.6 Then c = RGB(255, 255, 235)
                Else
                    If r <= 10.5 Then c = RGB(190, 48, 255)
                    If r <= 7.4 AndAlso r >= 4.2 Then c = RGB(255, 82, 224)
                    If r <= 3.2 Then c = RGB(240, 225, 255)
                End If
                If c >= 0 Then SetPixel img, f * 24 + x, y, c
            Next
        Next
    Next
    SetFrames img, 24, 24
    Return img
End Function

Function MakeReticleImg() As Integer
    Dim img As Integer = CreateImage(32, 32)
    Dim x, y As Integer
    For y = 0 To 31
        For x = 0 To 31
            If (x < 9 OrElse x > 22) AndAlso (y = 2 OrElse y = 29) Then SetPixel img, x, y, RGB(120, 248, 255)
            If (y < 9 OrElse y > 22) AndAlso (x = 2 OrElse x = 29) Then SetPixel img, x, y, RGB(120, 248, 255)
            If (x = 15 OrElse x = 16) AndAlso (y = 15 OrElse y = 16) Then SetPixel img, x, y, RGB(255, 215, 90)
        Next
    Next
    Return img
End Function

Function MakeHaloImg(col As Integer) As Integer
    Dim img As Integer = CreateImage(64, 64)
    Dim x, y As Integer
    Dim k As Double
    For y = 0 To 63
        For x = 0 To 63
            k = 1.0 - Sqr((x - 31.5) * (x - 31.5) + (y - 31.5) * (y - 31.5)) / 31.5
            If k > 0 Then SetPixel img, x, y, MixCol(0, col, k * k * k)
        Next
    Next
    Return img
End Function

Public Sub InitSprites()
    Dim i As Integer
    Dim shipImg As Integer = MakeShipSheet()
    orbImg = MakeOrbSheet()
    haloSolar = MakeHaloImg(RGB(255, 185, 55))
    haloVoid = MakeHaloImg(RGB(255, 65, 220))
    haloCyan = MakeHaloImg(RGB(70, 235, 255))
    hero = New Sprite2D(shipImg, shipX, shipY)
    hero.Zoom(1.18)
    hero.Play(0, 3, 18)
    reticle = New Sprite2D(MakeReticleImg(), aimX, aimY)
    reticle.Zoom(1.15)
    For i = 0 To MAX_ORBS - 1
        orbs(i) = New Sprite2D(orbImg, -100, -100)
        orbs(i).Zoom(1.15)
        orbActive(i) = False
    Next
    For i = 0 To 19
        trailX(i) = shipX
        trailY(i) = shipY
        trailPhase(i) = 0
    Next
End Sub

Sub SpawnOrbFrom3D(sx As Double, sy As Double, pol As Integer)
    Dim k As Integer = orbNext
    Dim cx1, cy1, cx2, cy2, tx, ty, side As Double
    orbNext = (orbNext + 1) Mod MAX_ORBS
    side = -140.0
    If (k Mod 2) = 0 Then side = 140.0
    tx = shipX + (NextRandom(120) - 60)
    ty = SH + 80.0
    cx1 = sx + side : cy1 = sy + 120.0
    cx2 = tx - side * 0.5 : cy2 = shipY - 40.0
    orbPath(k) = New SpritePath(sx, sy)
    orbPath(k).CurveTo(cx1, cy1, cx2, cy2, tx, ty, 32)
    orbs(k).Frame = pol
    orbs(k).Zoom(1.2)
    orbs(k).Follow(orbPath(k), 320.0 + wave * 18.0, False, True)
    orbActive(k) = True
    orbGrazed(k) = False
    orbPhase(k) = pol
End Sub

Public Sub UpdateSprites(stepDt As Double)
    Dim i As Integer
    Dim pan, bank As Double
    For i = 0 To reqOrbCount - 1
        SpawnOrbFrom3D reqOrbX(i), reqOrbY(i), reqOrbPhase(i)
    Next
    For i = 19 To 1 Step -1
        trailX(i) = trailX(i - 1)
        trailY(i) = trailY(i - 1)
        trailPhase(i) = trailPhase(i - 1)
    Next
    trailX(0) = shipX
    trailY(0) = shipY + 22.0
    trailPhase(0) = phase

    bank = ClampD(shipVX / 480.0, -0.35, 0.35)
    hero.Position(shipX, shipY)
    hero.Angle = bank * 28.0
    hero.Shear(bank * 0.22, 0)
    hero.Warp(0, -Abs(bank) * 4.0, -phaseFlash * 6.0)
    hero.Warp(1, Abs(bank) * 4.0, -phaseFlash * 6.0)
    hero.Update(stepDt)
    reticle.Position(aimX, aimY)
    reticle.Turn(95.0 * stepDt)
    reticle.Update(stepDt)

    For i = 0 To MAX_ORBS - 1
        If orbActive(i) Then
            orbs(i).Update(stepDt)
            If Not orbs(i).Following Then
                orbActive(i) = False
            ElseIf mode = 1 Then
                pan = (orbs(i).X - 640.0) / 640.0
                If hero.Hits(orbs(i), True) Then
                    orbActive(i) = False
                    If orbPhase(i) = phase Then
                        resonance = Min(100.0, resonance + 14.0)
                        BumpCombo 1
                        AddScore 100
                        hero.Bump(0.24, 0.28)
                        PlayAbsorbSfx pan
                        SpawnPopup orbs(i).X, orbs(i).Y - 12, "ABSORB +" & (100 * mult), PhasePrimary(phase)
                    ElseIf invulnT <= 0 Then
                        shield -= 1 : combo = 0 : mult = 1 : invulnT = 1.15 : hitFlash = 1.0 : shake = 0.85
                        hero.Bump(0.55, 0.42)
                        PlayHurtSfx
                        SpawnPopup shipX, shipY - 24, "SHIELD HIT", RGB(255, 80, 100)
                        If shield <= 0 Then
                            mode = 3 : SaveBest : Announce "Mission Over"
                        End If
                    End If
                ElseIf Not orbGrazed(i) AndAlso hero.Overlaps(orbs(i)) Then
                    orbGrazed(i) = True : grazes += 1
                    resonance = Min(100.0, resonance + 10.0)
                    BumpCombo 1
                    AddScore 50
                    PlayGrazeSfx pan
                    SpawnPopup orbs(i).X, orbs(i).Y - 12, "GRAZE +" & (50 * mult), PhaseAccent(phase)
                End If
            End If
        End If
    Next
End Sub

Public Sub DrawSprites2D()
    Dim i, col As Integer
    Dim rad As Double
    SetBlend 1
    For i = 0 To 18
        SetAlpha QA((19 - i) / 28.0)
        If trailPhase(i) = 0 Then
            DrawSprite haloSolar, CInt(trailX(i)), CInt(trailY(i) + i * 3), 0, Q(0.85 - i * 0.036)
        Else
            DrawSprite haloVoid, CInt(trailX(i)), CInt(trailY(i) + i * 3), 0, Q(0.85 - i * 0.036)
        End If
    Next
    SetAlpha QA(0.65 + CInt(lvlBass * 10) * 0.03)
    DrawSprite haloCyan, CInt(shipX), CInt(shipY + 18), 0, Q(1.3 + CInt(lvlBass * 10) * 0.05)

    If phaseFlash > 0.02 Then
        rad = 36.0 + (1.0 - phaseFlash) * 520.0
        SetAlpha QA(phaseFlash * 0.85)
        LineWidth 4.0
        Circle CInt(shipX), CInt(shipY), CInt(rad), PhasePrimary(phase), False
        LineWidth 1.0
    End If
    If overdriveT > 0.02 Then
        SetAlpha QA(overdriveT)
        LineWidth 3.0
        For i = 0 To MAX_ENEMIES - 1
            If eOnScreen(i) Then Line CInt(shipX), CInt(shipY), CInt(eSX(i)), CInt(eSY(i)), PhaseAccent(phase)
        Next
        LineWidth 1.0
    End If
    SetBlend 0
    SetAlpha 1

    For i = 0 To MAX_GATES - 1
        If gOnScreen(i) AndAlso Not gPassed(i) Then
            SetAlpha 0.65
            Rect CInt(gSX(i) - 18), CInt(gSY(i) - 18), 36, 36, PhasePrimary(gPhase(i)), False
            SetAlpha 1
        End If
    Next
    For i = 0 To MAX_ENEMIES - 1
        If eAlive(i) AndAlso eOnScreen(i) Then
            col = PhasePrimary(ePhase(i))
            Circle CInt(eSX(i)), CInt(eSY(i)), 16, col, False
            If i = lockIdx Then
                LineWidth 2.0
                Circle CInt(eSX(i)), CInt(eSY(i)), 24, RGB(120, 255, 255), False
                LineWidth 1.0
            End If
        End If
    Next
    For i = 0 To MAX_ORBS - 1
        If orbActive(i) Then
            SetBlend 1
            SetAlpha 0.65
            If orbPhase(i) = 0 Then DrawSprite haloSolar, CInt(orbs(i).X), CInt(orbs(i).Y), 0, 0.9 Else DrawSprite haloVoid, CInt(orbs(i).X), CInt(orbs(i).Y), 0, 0.9
            SetBlend 0
            SetAlpha 1
            orbs(i).Draw()
        End If
    Next
    If invulnT <= 0 OrElse (CInt(invulnT * 18) Mod 2 = 0) Then hero.Draw()
    If mode = 1 Then reticle.Draw()
    If hitFlash > 0.02 Then
        SetAlpha QA(hitFlash * 0.32)
        Rect 0, 0, SW, SH, RGB(255, 40, 75)
        SetAlpha 1
    End If
End Sub
