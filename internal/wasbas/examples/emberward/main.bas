' Ember Ward | Hold the inner circle against three waves.
' Hold the pointer to fire. Left and Right turn the lance, Z fires.
' Click the core or press Space for a nova. P pauses and Enter restarts.
Const CX = 480
Const CY = 270
Const TEAL = &H50F3EB
Const WARM = &HFFB763
Const PALE = &HF7F3E7
Const FAINT = &H99B0CC
Const NIGHT = &H070D1E
Const TAU = 6.28318530718
Dim mode, wave, life, score, chain, sent, defeated, lastX, lastY As Integer
Dim hp(11), tone(11) As Integer
Dim angle(11), radius(11), drift(11), born(11), blast(11), px(11), py(11) As Double
Dim tm, dt, aim, since, nextEnemy, charge, flare, hurt, ray, streak, healed As Double
Dim tap As Boolean

Sub BeginRaid()
    wave = 1
    score = 0
    life = 5
    charge = 1
    mode = 1
    since = 5
    flare = 5
    healed = 5
    hurt = 5
    chain = 0
    streak = 0
    sent = 0
    defeated = 0
    nextEnemy = 0
    aim = -1.571
    For j As Integer = 0 To 11
        hp(j) = 0
        blast(j) = 5
    Next
End Sub

Sub Spawn()
    If sent >= 36 OrElse sent >= wave * 12 Then Return
    For j As Integer = 0 To 11
        If hp(j) = 0 And blast(j) > 0.9 Then
            angle(j) = sent * 2.4 - 1.571
            radius(j) = 208
            drift(j) = 0.26 * Sin(sent * 3.78)
            born(j) = 0
            hp(j) = 1
            tone(j) = &HFF5B50
            If sent Mod 4 = 3 Then
                hp(j) = 2
                tone(j) = &HFF67DF
            End If
            sent += 1
            nextEnemy = 1.05 - wave * 0.18
            Exit For
        End If
    Next
End Sub

Sub BreakOrb(j As Integer, reward As Boolean)
    blast(j) = 0
    hp(j) = 0
    defeated += 1
    If reward Then
        chain = Min(8, chain + 1)
        streak = 1.55
        score += 100 * chain
        charge = Min(1, charge + 0.085)
    Else
        life -= 1
        hurt = 0
        chain = 0
    End If
End Sub

Sub AimLance()
    Dim mx As Integer = MouseX()
    Dim my As Integer = MouseY()
    Dim dx As Double = mx - CX
    Dim dy As Double = my - CY
    Dim far As Boolean = dx * dx + dy * dy > 1600
    If (mx <> lastX Or my <> lastY Or tap) And far Then
        If dx = 0 Then dx = 0.001
        aim = Atn(dy / dx)
        If dx < 0 Then aim += TAU * 0.5
    End If
    lastX = mx
    lastY = my
    If KeyDown(KEY_LEFT) Then aim -= dt * 3.9
    If KeyDown(KEY_RIGHT) Then aim += dt * 3.9
    If (KeyHit(KEY_SPACE) Or (tap And Not far)) And charge >= 1 Then
        charge = 0
        flare = 0
    End If
    If since < 0.17 Then Return
    If Not (KeyDown(KEY_Z) Or ((MouseDown(1) Or tap) And far)) Then Return
    since = 0
    ray = aim
    Dim target As Integer = -1
    Dim best As Double = 270
    For j As Integer = 0 To 11
        If hp(j) > 0 And radius(j) < best And Cos(angle(j) - aim) > 0 Then
            If Abs(Sin(angle(j) - aim)) * radius(j) < 33 Then
                best = radius(j)
                target = j
                ray = angle(j)
            End If
        End If
    Next
    If target >= 0 Then
        hp(target) -= 1
        If hp(target) = 0 Then BreakOrb target, True
    End If
End Sub

Sub Advance()
    since += dt
    flare += dt
    hurt += dt
    healed += dt
    nextEnemy -= dt
    streak -= dt
    If streak <= 0 Then chain = 0
    charge = Min(1, charge + dt / 16)
    If nextEnemy <= 0 Then Spawn
    For j As Integer = 0 To 11
        blast(j) += dt
        If hp(j) > 0 Then
            born(j) += dt
            angle(j) += drift(j) * dt
            radius(j) -= (26 + wave * 8 + (j Mod 3) * 3) * dt
            px(j) = CX + Cos(angle(j)) * radius(j)
            py(j) = CY + Sin(angle(j)) * radius(j)
            If flare < 0.48 And radius(j) <= 35 + flare * 470 Then
                BreakOrb j, True
            ElseIf radius(j) < 38 Then
                BreakOrb j, False
            End If
        End If
    Next
    AimLance
    If life <= 0 Then
        mode = 3
    ElseIf defeated = 36 Then
        mode = 4
    ElseIf defeated = wave * 12 Then
        wave += 1
        life = Min(5, life + 1)
        healed = 0
        nextEnemy = 1.6
    End If
End Sub

Sub Arena()
    Cls NIGHT
    Effect2D "nebula", 270, 125, 380, tm, &H42337F, 0.25, 0.26, 12, 0.24
    Effect2D "fireflies", 510, 250, 356, tm, &H4DDFFF, 1.6, 0.45
    SetAlpha 0.48
    Circle CX, CY, 213, NIGHT
    SetAlpha 1
    For j As Integer = 0 To 3
        Circle CX, CY, 87 + j * 42, &H1B3450, False
    Next
    For j As Integer = 0 To 71
        Dim a As Double = TAU * j / 72
        Dim r As Double = 219
        Dim ink As Integer = &H315879
        If j Mod 6 = 0 Then
            r = 226
            ink = &HC28B56
        End If
        Line CX + Cos(a) * 213, CY + Sin(a) * 213, CX + Cos(a) * r, CY + Sin(a) * r, ink
    Next
    If mode = 0 Then
        Effect2D "portal", CX, CY, 179, tm, &H8B54FF, 1.8
        Effect2D "spellcast", CX, CY, 146, tm, WARM, 1.3, 0.6
        Return
    End If
    If hurt < 0.62 Then Effect2D "fire", CX, CY, 97, hurt, -1, 0.8, 1, 0, 1 - hurt / 0.62
    If healed < 1.45 Then Effect2D "healing", CX, CY, 125, healed
    If flare < 0.84 Then
        Effect2D "shockwave", CX, CY, 236, flare, TEAL, 1.3, 1.7
        If flare < 0.48 Then Circle CX, CY, 35 + flare * 470, TEAL, False
    End If
    For j As Integer = 0 To 11
        Dim x As Double = px(j)
        Dim y As Double = py(j)
        If hp(j) > 0 Then
            If born(j) < 0.7 Then Effect2D "ripple", x, y, 46, born(j), tone(j), 0.25
            Effect2D "plasma", x, y, 25, tm, tone(j), 0.35, 1, 0, 1, j + 2
            Circle x, y, 12, tone(j), False
            Circle x, y, 7, &H260F26
            Circle x, y, 3, PALE
            If hp(j) = 2 Then Circle x, y, 20, &HFF9EDD, False
        ElseIf blast(j) < 0.84 Then
            Effect2D "explosion", x, y, 44, blast(j), tone(j), 0.67, 1.65
            Effect2D "sparkles", x, y, 46, blast(j), WARM, 0.65, 1, 0, 1 - blast(j)
        End If
    Next
    Line CX, CY, CX + 211 * Cos(aim), CY + 211 * Sin(aim), &H367591
    If since < 0.16 Then
        Effect2D "laser", CX + 116 * Cos(ray), CY + 116 * Sin(ray), 98, since, TEAL, 0.7, 1, ray * 360 / TAU, 1 - since * 6
        Effect2D "muzzleflash", CX + 48 * Cos(ray), CY + 48 * Sin(ray), 23, since, WARM, 0.6, 5, ray * 360 / TAU
    End If
    Effect2D "spellcast", CX, CY, 44, tm, TEAL, 0.65
    If charge >= 1 Then Effect2D "sparkles", CX, CY, 55, tm, WARM, 0.55
    Triangle CX + 60 * Cos(aim), CY + 60 * Sin(aim), CX + 47 * Cos(aim - 0.12), CY + 47 * Sin(aim - 0.12), CX + 47 * Cos(aim + 0.12), CY + 47 * Sin(aim + 0.12), TEAL
    Circle CX + 207 * Cos(aim), CY + 207 * Sin(aim), 6, TEAL, False
    Circle CX, CY, 8, PALE
End Sub

Sub Centered(y As Integer, title As String, sz As Integer, ink As Integer)
    TextSize sz
    DrawText CX - Len(title) * sz * 0.3, y, title, ink
End Sub

Sub Display()
    TextSize 15
    DrawText 30, 26, "EMBER  /  WARD", WARM
    DrawText 804, 26, "WAVE   " & Str(wave) & " / 3", PALE
    DrawText 30, 82, "CORE", FAINT
    For j As Integer = 0 To 4
        Dim col As Integer = &H26334B
        If life > j Then col = TEAL
        Rect 30 + j * 23, 106, 19, 6, col
    Next
    DrawText 804, 82, "SCORE", FAINT
    TextSize 24
    DrawText 803, 103, Str(score), PALE
    If chain > 1 Then DrawText 803, 144, "x" & Str(chain), WARM
    TextSize 15
    DrawText 30, 448, "NOVA    SPACE", WARM
    Rect 30, 474, 152, 6, &H26334B
    If charge > 0 Then Rect 30, 474, 152 * charge, 6, WARM
    DrawText 804, 463, "P   PAUSE", FAINT
    If mode = 1 Then
        Centered 504, "HOLD TO FIRE   /   TAP CORE FOR NOVA", 14, FAINT
        Return
    End If
    Dim title As String = "EMBER WARD"
    If mode = 2 Then title = "PAUSED"
    If mode = 3 Then title = "CORE LOST"
    If mode = 4 Then
        title = "WARD SECURED"
        Effect2D "fireworks", 168, 240, 114
        Effect2D "fireworks", 790, 288, 114, -1, TEAL
    End If
    SetAlpha 0.84
    Rect 224, 192, 512, 157, NIGHT
    SetAlpha 1
    Centered 209, title, 44, PALE
    Centered 272, "DESTROY THE ORBS BEFORE THEY REACH THE CORE", 15, TEAL
    Centered 308, "CLICK  /  ENTER", 17, WARM
    Centered 503, "AIM + HOLD   OR   LEFT / RIGHT + Z", 15, FAINT
End Sub

Screen 960, 540
BeginRaid
mode = 0
Do
    If KeyHit(KEY_ESCAPE) Then Exit Do
    dt = Min(0.06, DeltaTime())
    tap = MouseHit(1)
    If mode <> 1 And (KeyHit(KEY_ENTER) Or tap) Then
        If mode <> 2 Then BeginRaid
        mode = 1
        tap = False
    ElseIf KeyHit(KEY_P) Then
        If mode = 1 Or mode = 2 Then mode = 3 - mode
    End If
    If mode <> 2 Then tm += dt
    If mode = 1 Then Advance
    Arena
    Display
    Flip
Loop
