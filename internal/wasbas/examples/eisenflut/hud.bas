' EISENFLUT - hud.bas: the battle instruments. Crosshair with heat and reload arcs, curved hull, shield and energy
' bars, a heading-up radar with terrain relief, objective, radio, boss bar, markers, warnings and the cinema bars.
Import state
Import maths
Import texts
Import ui
Import terrain
Import swarm
Import mission
Import radio
Import engine
Dim scope, rSize, lastHit, lastKill, clumps As Integer : Dim radarT, hitT, killT, hurtAng As Double : Dim killN As Integer
Dim clx(5), clz(5) As Double
Const RR = 170.0 ' metres from the radar centre to its rim

Public Sub HudInit()
    rSize = If(tiny, 12, 56) : scope = CreateImage(rSize, rSize)
End Sub

' Relief repaints the radar ground with the tank's heading up, and samples the densest drone groups.
Sub Relief()
    Dim i, j As Integer : Dim h As Double = rSize * 0.5
    Dim sn As Double = SinR(plYaw * D2R)
    Dim cs As Double = CosR(plYaw * D2R)
    For j = 0 To rSize - 1
        For i = 0 To rSize - 1
            Dim a As Double = (i + 0.5 - h) / h
            Dim b As Double = (h - j - 0.5) / h
            If a * a + b * b > 1 Then
                SetPixel scope, i, j, -1
                Continue For
            End If
            Dim x As Double = plX + (a * cs - b * sn) * RR
            Dim z As Double = plZ - (a * sn + b * cs) * RR
            Dim y As Double = HeightAt(x, z)
            Dim v As Double = Clamp(0.45 + (y - HeightAt(x + 6, z + 6)) * 0.09 + (y - plY) * 0.008, 0.08, 1)
            If Abs(x) > WORLD OrElse Abs(z) > WORLD Then v = 0
            SetPixel scope, i, j, RGB(CInt(8 + 26 * v), CInt(20 + 92 * v), CInt(28 + 100 * v))
        Next
    Next
    clumps = 0
    For i = 0 To 5
        If SwarmClump(i, 220) Then
            clx(clumps) = swHX : clz(clumps) = swHZ : clumps += 1
        End If
    Next
End Sub

' Blip turns a world point into radar pixels around 1150, 128; edge clamps it to the rim.
Function Blip(x As Double, z As Double, ByRef px As Double, ByRef py As Double, edge As Boolean) As Boolean
    Dim dx As Double = x - plX : Dim dz As Double = z - plZ
    Dim sn As Double = SinR(plYaw * D2R)
    Dim cs As Double = CosR(plYaw * D2R)
    Dim a As Double = (dx * cs - dz * sn) / RR
    Dim b As Double = (-dx * sn - dz * cs) / RR
    Dim l As Double = Sqr(a * a + b * b)
    If l > 0.94 Then
        If Not edge Then Return False
        a *= 0.94 / l : b *= 0.94 / l
    End If
    px = 1150 + a * 100 : py = 128 - b * 100
    Return True
End Function

Sub Radar()
    Dim i As Integer : Dim px, py As Double : radarT -= rdt
    If radarT <= 0 Then
        radarT = 0.22 : Relief
    End If
    SetAlpha 0.82 : Circle 1150, 128, 106, GLASS : DrawImage scope, 1050, 28, 200, 200 : SetAlpha 1
    SetBlend 1
    For i = 0 To clumps - 1
        If Blip(clx(i), clz(i), px, py, False) Then
            SetAlpha 0.3 : Circle px, py, 9, RED : SetAlpha 0.7 : Circle px, py, 3, RED
        End If
    Next
    SetBlend 0 : SetAlpha 1
    For i = 0 To TGMAX
        If tgKind(i) = T_WALKER OrElse tgKind(i) = T_BOSS Then
            If Blip(tgX(i), tgZ(i), px, py, False) Then Rect px - 4, py - 4, If(tgKind(i) = T_BOSS, 11, 7), If(tgKind(i) = T_BOSS, 11, 7), RED
        ElseIf tgKind(i) = T_STRUCT AndAlso Blip(tgX(i), tgZ(i), px, py, False) Then
            Triangle px - 5, py, px, py - 6, px + 5, py, AMBER : Triangle px - 5, py, px, py + 6, px + 5, py, AMBER
        End If
    Next
    For i = 0 To mkN - 1
        If Blip(mkX(i), mkZ(i), px, py, True) Then
            Circle px, py, 7 + 2 * SinR(rt * 5), AMBER, False
        End If
    Next
    Triangle 1150, 119, 1144, 135, 1156, 135, WHITE : UiArc 1150, 128, 104, 0, 2 * PI, CYAN, 1.5, 0.7
    UiArc 1150, 128, 52, 0, 2 * PI, CYAN, 1, 0.2
    UiGlow 1150, 128, 1150 + SinR(rt * 2) * 100, 128 - CosR(rt * 2) * 100, CYAN, 0.35, 1
    For i = 0 To 11
        Dim a As Double = i * PI / 6
        UiGlow 1150 + SinR(a) * 108, 128 - CosR(a) * 108, 1150 + SinR(a) * 114, 128 - CosR(a) * 114, CYAN, 0.6, 1
    Next
    Dim n As Double = plYaw * D2R : UiText 1150 + SinR(n) * 90, 120 - CosR(n) * 90, "N", 16, WHITE, 1
End Sub

' Far writes a distance on its own small plate.
Sub Far(x As Double, y As Double, d As Integer)
    Dim s As String = d & " m" : Dim w As Double = UiW(s, 16) : UiPlate x - w * 0.5 - 5, y - 1, w + 10, 20 : UiText x, y, s, 16, AMBER, 1
End Sub

' Bar draws a segmented arc around the screen centre from angle a0 towards a1, filled to v.
Sub Bar(r As Double, a0 As Double, a1 As Double, v As Double, color As Integer, w As Double)
    Dim i As Integer
    Dim d As Double = (a1 - a0) / 20
    LineWidth w + 6 : SetAlpha 0.4
    For i = 0 To 19 : Line 640 + SinR(a0 + d * i) * r, 360 - CosR(a0 + d * i) * r, 640 + SinR(a0 + d * i + d) * r, 360 - CosR(a0 + d * i + d) * r, GLASS : Next
    For i = 0 To 19
        Dim a As Double = a0 + d * i : Dim lit As Boolean = i < v * 20 - 0.01
        UiGlow 640 + SinR(a) * r, 360 - CosR(a) * r, 640 + SinR(a + d * 0.72) * r, 360 - CosR(a + d * 0.72) * r, If(lit, color, GREY), If(lit, 1.0, 0.25), w
    Next
End Sub

Sub Gauges()
    Dim i As Integer : Dim low As Boolean = plHull < plHullMax * 0.25
    Dim hull As Integer = If(low, RED, AMBER)
    Bar 450, 3.86, 4.55, plHull / Max(1.0, plHullMax), hull, 9 : Bar 432, 3.87, 4.54, plShield / Max(1.0, plShieldMax), CYAN, 5
    UiPlate 362, 650, 152, 58 : UiPlate 738, 628, 178, 80 : UiPlate 1144, 594, 92, 116, 0.3
    UiText 372, 656, TX("HÜLLE ", "HULL ") & CInt(Max(0.0, plHull)), 22, hull
    UiText 372, 684, TX("SCHILD ", "SHIELD ") & CInt(Max(0.0, plShield)), 18, CYAN : Bar 450, 2.42, 1.73, plEnergy / 100.0, WHITE, 6
    UiText 908, 632, TX("SCHUB", "BOOST"), 16, WHITE, 2
    UiText 908, 684, TX("RAKETEN ", "MISSILES ") & If(wpMissile >= 1, TX("BEREIT", "READY"), CInt(wpMissile * 100) & " %"), 18, If(wpMissile >= 1, AMBER, GREY), 2
    For i = 0 To 7
        Dim x As Double = 746 + i * 21 : Rect x, 660, 14, 14, If(wpMissile * 8 > i, AMBER, GREY), wpMissile * 8 > i
    Next
    Dim full As Boolean = wpNova >= 1 : UiArc 1190, 640, 38, 0, 2 * PI, GREY, 3, 0.4
    UiArc 1190, 640, 38, 0, 2 * PI * Clamp(wpNova, 0, 1), If(full, WHITE, CYAN), 5
    If full Then UiArc 1190, 640, 46 + 3 * SinR(rt * 7), 0, 2 * PI, CYAN, 2, 0.6
    UiText 1190, 631, If(full, "F", CInt(wpNova * 100) & "%"), 18, If(full, WHITE, CYAN), 1
    UiText 1190, 688, "NOVA", 18, If(full, WHITE, CYAN), 1
End Sub

Sub Crosshair()
    Dim x As Double = curX : Dim y As Double = curY
    Dim c As Integer = If(aimHot, RED, AMBER)
    Dim i As Integer : Circle x, y, 2, WHITE
    For i = 0 To 3
        Dim a As Double = i * PI * 0.5 : UiGlow x + SinR(a) * 8, y - CosR(a) * 8, x + SinR(a) * 15, y - CosR(a) * 15, c
    Next
    UiArc x, y, 27, PI * 1.15, PI * 1.85, GREY, 2, 0.35
    UiArc x, y, 27, PI * 1.15, PI * (1.15 + 0.7 * Clamp(wpHeat, 0, 1)), If(wpHeat > 0.8, RED, AMBER), 3
    UiArc x, y, 27, PI * 0.15, PI * 0.85, GREY, 2, 0.35
    UiArc x, y, 27, PI * (0.85 - 0.7 * Clamp(wpCannon, 0, 1)), PI * 0.85, If(wpCannon >= 1, CYAN, GREY), 3
    If nHit > lastHit Then hitT = 0.14
    lastHit = nHit : hitT -= rdt
    If hitT > 0 Then
        For i = 0 To 3
            Dim b As Double = PI * 0.25 + i * PI * 0.5
            UiGlow x + SinR(b) * 10, y - CosR(b) * 10, x + SinR(b) * 20, y - CosR(b) * 20, WHITE
        Next
    End If
    Dim k As Integer = kDrone + kWalker
    If k > lastKill Then
        killN = If(killT > 0, killN, 0) + k - lastKill : killT = 0.8
    End If
    lastKill = k : killT -= rdt
    If killT > 0 Then UiText x + 40, y + 28, "+" & killN, 18, WHITE, 0, Min(1.0, killT * 3)
    For i = 0 To lockN - 1
        Project lockX(i), lockY(i), lockZ(i)
        If prD > 0 Then
            Dim s As Double = 11 + 3 * SinR(rt * 9 + i)
            UiGlow prX - s, prY, prX, prY - s, RED : UiGlow prX, prY - s, prX + s, prY, RED : UiGlow prX + s, prY, prX, prY + s, RED
            UiGlow prX, prY + s, prX - s, prY, RED
        End If
    Next
End Sub

' Markers shows diamonds with the distance on screen, arrows at the edge for what is outside.
Sub Markers()
    Dim i As Integer
    For i = 0 To mkN - 1
        Project mkX(i), HeightAt(mkX(i), mkZ(i)) + 16, mkZ(i)
        Dim d As Integer = CInt(Dist3(mkX(i) - plX, 0, mkZ(i) - plZ))
        If prD > 0 AndAlso prX > 40 AndAlso prX < 1240 AndAlso prY > 30 AndAlso prY < 690 Then
            UiGlow prX - 9, prY, prX, prY - 9, AMBER : UiGlow prX, prY - 9, prX + 9, prY, AMBER
            UiGlow prX + 9, prY, prX, prY + 9, AMBER : UiGlow prX, prY + 9, prX - 9, prY, AMBER
            Far prX, prY + 13, d
        Else
            Dim dx As Double = mkX(i) - plX
            Dim dz As Double = mkZ(i) - plZ
            Dim a As Double = AtnR(dx * rX + dz * rZ, dx * fX + dz * fZ)
            Dim x As Double = 640 + SinR(a) * 330
            Dim y As Double = 360 - CosR(a) * 250
            Triangle x + SinR(a) * 16, y - CosR(a) * 16, x + CosR(a) * 9, y + SinR(a) * 9, x - CosR(a) * 9, y - SinR(a) * 9, AMBER
            Far x - SinR(a) * 24, y + CosR(a) * 18 - 8, d
        End If
    Next
End Sub

' Damage shows a red vignette, an arc towards the shooter and the low hull warning.
Sub Damage()
    Dim i As Integer : Dim low As Boolean = plAlive AndAlso plHull < plHullMax * 0.25
    Dim v As Double = Max(hurtT * 0.55, If(low, 0.28 + 0.14 * SinR(rt * 5), 0.0))
    If v > 0.02 Then
        For i = 0 To 7
            Dim t As Double = (8 - i) * 9
            SetAlpha v * 0.13 : Rect 0, 0, SW, t, RED : Rect 0, SH - t, SW, t, RED : Rect 0, t, t, SH - 2 * t, RED
            Rect SW - t, t, t, SH - 2 * t, RED
        Next
        SetAlpha 1
    End If
    If hurtT > 0.05 Then
        Dim dx As Double = plHitX - plX : Dim dz As Double = plHitZ - plZ : hurtAng = AtnR(dx * rX + dz * rZ, dx * fX + dz * fZ)
        UiArc 640, 360, 190, hurtAng - 0.35, hurtAng + 0.35, RED, 6, Min(1.0, hurtT * 1.5)
    End If
    If low Then UiHead 640, 100, TX("HÜLLE KRITISCH", "HULL CRITICAL"), 26, RED, 1, 0.2, 0.6 + 0.4 * SinR(rt * 8)
End Sub

' Info holds objective, score, boss bar, radio and hint.
Sub Info()
    Dim i As Integer : UiPanel 18, 18, 430, 86, CYAN, 0.62, 10
    UiText 34, 28, "MISSION " & mission & " · " & MName(mission), 16, CYAN : UiText 34, 50, MTask(mission), 18, WHITE
    Dim prog As String = msDone & " / " & msTotal
    If mission = 4 Then prog = msDone & " s / " & msTotal & " s"
    If mission = 6 Then prog = msDone & " %"
    If mission = 2 Then prog &= TX("   durch: ", "   leaked: ") & msLeak & " / 3"
    UiText 34, 76, prog, 18, AMBER : Rect 270, 84, 160, 5, GREY
    Rect 270, 84, 160 * Clamp(msDone / Max(1, msTotal), 0, 1), 5, AMBER
    If Not egOn Then UiPlate 1128, 250, 136, If(combo > 4, 94, 60) : UiText 1256, 252, "" & score, 30, WHITE, 2
    If Not egOn Then UiText 1256, 288, TX("Metall ", "Metal ") & scrap, 16, GREY, 2
    If combo > 4 Then
        UiText 1256, 312, "× " & Min(8, 1 + combo \ 25) & "  " & TX("Serie ", "Combo ") & combo, 18, AMBER, 2
        Rect 1256 - 110 * Clamp(comboT / 3, 0, 1), 336, 110 * Clamp(comboT / 3, 0, 1), 4, AMBER
    End If
    If bossOn AndAlso bossHp > 0 Then
        Dim name As String = If(bossKind = W_SCORPION, TX("SKORPION", "SCORPION"), If(bossKind = W_COLOSSUS, TX("KOLOSS", "COLOSSUS"), TX("SCHWARMKÖNIGIN", "SWARM QUEEN")))
        Dim x As Integer = If(egOn, 466, 500) : Dim w As Integer = If(egOn, 360, 440) : UiPanel x - 12, 14, w + 24, 56, RED, 0.6, 8
        UiHead x + w \ 2, 22, name, 20, RED, 1, 0.45 : Rect x, 50, w, 12, GLASS : Rect x + 2, 52, (w - 4) * Clamp(bossHp, 0, 1), 8, RED
        SetBlend 1 : SetAlpha 0.35 : Rect x, 47, w * Clamp(bossHp, 0, 1), 18, RED : SetBlend 0
        SetAlpha 1
        For i = 1 To 2
            Rect x - 1 + i * w \ 3, 46, 3, 20, WHITE
        Next
        Rect x, 50, w, 12, GREY, False
    End If
    If raT < 6 Then
        Dim slide As Double = (1 - Smooth(0, 0.25, raT)) * 60 + Smooth(5.6, 6, raT) * 500
        UiPanel 18 - slide, 116, 430, 104, AMBER, 0.66, 10
        For i = 0 To 11
            Dim amp As Double = 3 + 17 * Abs(SinR(rt * 9 + i * 1.7) * SinR(rt * 3.1 + i * 0.6)) * If(raT < 3.5, 1.0, 0.15)
            UiGlow 36 + i * 5 - slide, 146 - amp, 36 + i * 5 - slide, 146 + amp, AMBER
        Next
        UiText 104 - slide, 128, "V E R A", 16, AMBER : UiWrap 104 - slide, 150, raText, 33, 16, WHITE, CInt(Int(raT * 55))
    End If
    If msHint > 0 AndAlso cineT <= 0 Then
        Dim h As String = HintText(msHint)
        UiPanel 18, 232, 430, 70, AMBER, 0.72, 10 : UiWrap 34, 244, h, 40, 18, AMBER
    End If
End Sub

' Cinema bars and the name card of a boss entrance.
Sub Cinema()
    Dim k As Double = Smooth(0, 0.4, 3.6 - cineT) * Smooth(0, 0.3, cineT)
    Rect 0, 0, SW, 84 * k, 0 : Rect 0, SH - 84 * k, SW, 84 * k, 0
    Dim slide As Double = (1 - k) * 300
    UiPanel 80 - slide, 470, 620, 126, RED, 0.82 : UiHead 116 - slide, 488, cineName, 44, RED, 0, 0.18
    UiText 118 - slide, 556, cineSub, 20, WHITE : UiGlow 116 - slide, 546, 116 - slide + 540 * k, 546, RED
End Sub

' HudStep draws the whole battle display of this frame.
Public Sub HudStep()
    If cineT > 0 Then
        Cinema
        Exit Sub
    End If
    Damage
    If msState <> 1 Then Exit Sub
    Markers
    Gauges
    Info
    If Not egOn Then Radar
    Crosshair
End Sub
