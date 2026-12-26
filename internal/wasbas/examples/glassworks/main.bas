' Glassworks | Draw the landscape first. The moving lens has no pigment.
' Drag on the picture. The number strip selects any of the twenty samplers.
Const NIGHT = &H0A1025
Const SEA = &H66F5D6
Const PAPER = &HFFF2D6
Const MUTED = &H9AAAC5
Dim pick As Integer = 7
Dim mixed As Boolean = True
Dim compare, dragging, placed, hit As Boolean
Dim cx As Double = 480
Dim cy As Double = 255
Dim elapsed As Double
Dim mx, my As Integer

Function Two(n As Integer) As String
    Return Right("0" & Str(n), 2)
End Function

' The same named procedure pattern that Insert in the effect editor creates.
' A line moved above the sparkles leaves those sparks outside the warp.
Private Sub Fx_SolarTide(x As Double, y As Double)
    Effect2D "sparkles", x, y, 132, -1, &HFFDA79, 0.6, 0.75, 0, 0.85, 7
    Effect2D "swirl", x, y, 169, -1, -1, 0.85, 0.67, 0, 1, 1
    Effect2D "ripplewarp", x, y, 149, -1, -1, 0.46, 0.52, 0, 0.65, 1
End Sub

Sub Ridge(level As Integer, baseY As Integer, height As Integer, face As Integer, shade As Integer)
    For j As Integer = -1 To 14
        Dim x As Integer = j * 72 + level * 17
        Dim peak As Integer = baseY - 12 - (((j+5)*97 + j*j*17 + level*53) Mod height)
        If x > 300 And x < 640 Then peak = baseY - (baseY - peak) \ 3
        Triangle x-97, baseY, x, peak, x+105, baseY, face
        Triangle x, peak, x+105, baseY, x+25, baseY, shade
        Line x-34, peak+(baseY-peak)*0.35, x, peak, &HFC977F
    Next
End Sub

Sub Landscape()
    Cls NIGHT
    For j As Integer = 0 To 129
        Dim q As Double = j / 129.0
        Rect 0, 52+j*2, 960, 2, RGB(CInt(21+218*q*q), CInt(22+53*q*q), CInt(65+110*q-58*q*q))
    Next
    For j As Integer = 0 To 94
        Dim x As Integer = (j*181 + j*j*7) Mod 960
        Dim y As Integer = 60 + ((j*j*11 + j*71) Mod 153)
        Circle x, y, 0.7 + (j Mod 4)*0.26, &HFFC9B4
        If j Mod 12 = 0 Then
            Line x-4, y, x+4, y, PAPER
            Line x, y-4, x, y+4, PAPER
        End If
    Next
    ' Sunset, two fine orbital paths and layered crags.
    For j As Integer = 6 To 1 Step -1
        SetAlpha 0.06
        Circle 480, 225, 109+j*14, &HFF824F
    Next
    SetAlpha 1
    Circle 480, 225, 150, &HFFAB84, False
    Circle 480, 225, 155, &HB373A9, False
    For j As Integer = -55 To 55
        Dim half As Double = Sqr(12100 - 4*j*j)
        If j < -4 OrElse (j Mod 6) < 4 Then
            Rect 480-half, 225+j*2, half*2, 2, RGB(255, CInt(164-j*1.52), CInt(103-j*0.36))
        End If
    Next
    Ridge 1, 303, 88, &HA04477, &H7D386C
    Ridge 2, 314, 106, &H4C3268, &H30265A
    Ridge 3, 322, 85, &H251C49, &H151937
    For j As Integer = 0 To 71
        Rect 0, 322 + 2*j, 960, 2, RGB(CInt(72-j*0.78), CInt(40-j*0.3), CInt(94-j*0.7))
    Next
    For j As Integer = -16 To 16
        Line 480+j*16, 322, 480+j*135, 466, &H6458A4
    Next
    For j As Integer = 0 To 12
        Line 0, 322+j*j, 960, 322+j*j, &HA365AA
    Next
    For j As Integer = 1 To 53
        Dim shift As Double = Sin(elapsed*2+j*13) * (4+j*0.5)
        Dim dx As Integer = 18 + ((j*31) Mod 75)
        Dim y As Double = 322 + j*2.1
        SetAlpha 1 - j / 60.0
        Rect 480-dx+shift, y, dx*2, 1.4, &HFFC378
    Next
    SetAlpha 1
    ' A passing sailboat makes changes in sampling order easy to see.
    Dim boat As Double = 480 + 264*Sin(elapsed*0.36)
    Triangle boat-4, 254, boat-4, 342, boat-52, 342, PAPER
    Triangle boat+1, 275, boat+31, 342, boat+1, 342, SEA
    Triangle boat-52, 347, boat+41, 347, boat+18, 360, NIGHT
    Triangle boat-52, 347, boat-36, 360, boat+18, 360, NIGHT
    Line boat-77, 363, boat+36, 363, &HFD9A95
End Sub

Sub Controls()
    Rect 0, 0, 960, 52, NIGHT
    TextSize 21
    DrawText 24, 13, "GLASSWORKS", PAPER
    TextSize 14
    DrawText 205, 18, "DRAG THE LENS", MUTED
    Dim caption As String = Two(pick) & " / 20    " & UCase(EffectName2D(30+pick))
    If mixed Then caption = "SOLAR TIDE    /    3 LAYERS"
    If compare Then caption = "ORIGINAL"
    TextSize 18
    DrawText 934-Len(caption)*11, 15, caption, SEA
    Rect 0, 466, 960, 134, NIGHT
    TextSize 15
    For j As Integer = 1 To 20
        Dim x As Integer = 21 + 46*(j-1)
        Dim ink As Integer = MUTED
        Dim bg As Integer = &H192443
        If Not mixed And j = pick Then
            ink = NIGHT
            bg = SEA
        End If
        If mx >= x And mx < x+42 And my >= 480 And my < 520 Then ink = PAPER
        Rect x, 480, 42, 40, bg
        DrawText x+12, 491, Two(j), ink
    Next
    Rect 21, 532, 174, 48, &H202D4C
    Rect 204, 532, 174, 48, &H202D4C
    Rect 388, 532, 244, 48, &H202D4C
    Rect 642, 532, 295, 48, &H202D4C
    If mixed Then Rect 388, 577, 244, 3, SEA
    If compare Then Rect 642, 577, 295, 3, SEA
    DrawText 50, 547, "<   PREVIOUS", PAPER
    DrawText 247, 547, "NEXT   >", PAPER
    DrawText 414, 547, "M   MIX / SOLAR TIDE", SEA
    DrawText 681, 547, "SPACE   HOLD ORIGINAL", PAPER
End Sub

Screen 960, 600
Do
    If KeyHit(KEY_ESCAPE) Then Exit Do
    hit = MouseHit(1)
    mx = MouseX()
    my = MouseY()
    If KeyHit(KEY_RIGHT) OrElse (hit And my >= 532 And my < 580 And mx >= 204 And mx < 378) Then
        pick = (pick Mod 20) + 1
        mixed = False
    End If
    If KeyHit(KEY_LEFT) OrElse (hit And my >= 532 And my < 580 And mx >= 21 And mx < 195) Then
        pick = ((pick+18) Mod 20) + 1
        mixed = False
    End If
    If KeyHit(KEY_M) OrElse (hit And my >= 532 And my < 580 And mx >= 388 And mx < 632) Then mixed = Not mixed
    If hit And my >= 480 And my < 520 And mx >= 21 And mx < 937 Then
        pick = 1 + (mx-21) \ 46
        mixed = False
    End If
    If hit Then dragging = my >= 52 And my < 466
    If dragging And (hit Or MouseDown(1)) Then
        placed = True
        cx = mx
        cy = Min(466, Max(52, my))
    End If
    If Not MouseDown(1) Then dragging = False
    If KeyHit(KEY_R) Then placed = False
    compare = KeyDown(KEY_SPACE) Or (MouseDown(1) And Not dragging And mx >= 642 And my >= 532 And my < 580)
    elapsed = elapsed + Min(0.05, DeltaTime())
    If Not placed Then
        cx = 480 + Sin(elapsed*0.48)*107
        cy = 255 + Sin(elapsed*0.79)*36
    End If
    Landscape
    If Not compare Then
        If mixed Then
            Fx_SolarTide cx, cy
        Else
            Effect2D EffectName2D(30+pick), cx, cy, 169, elapsed
        End If
        SetAlpha 0.46
        Circle cx, cy, 169, PAPER, False
        SetAlpha 1
    End If
    Controls
    Flip
Loop
