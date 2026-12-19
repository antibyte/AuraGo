' hud.bas - everything drawn over the 3D viewscreen: the dark edge and corner marks, the heading tape, the compass ring that turns
' with the ship, the honeycomb of the shield (brighter at the edges, rippling when the level changes), the warp glow, the target
' brackets and the comm panel of a hailed ship, and the two status strips. Drawing only; the state comes from Bridge and Deck.
Import Bridge
Import Deck
Import Words
Const D2R = 0.0174533
Public Dim commText As String, commDe As Boolean

' Centered writes text with its middle at x.
Sub Centered(x As Integer, y As Integer, text As String, ink As Integer, sz As Integer)
    Say x - CInt(Len(text) * sz * 0.3), y, text, ink, sz
End Sub

' Bearing returns the compass word of a heading.
Public Function Bearing(h As Double) As String
    Dim k As Integer = (CInt(h / 45)) Mod 8
    Select Case k
        Case 0: Return "N"
        Case 1: Return "NE"
        Case 2: Return "E"
        Case 3: Return "SE"
        Case 4: Return "S"
        Case 5: Return "SW"
        Case 6: Return "W"
    End Select
    Return "NW"
End Function

' DrawBezel darkens the edges of the viewscreen and puts four corner marks on it.
Public Sub DrawBezel()
    Dim i As Integer
    For i = 0 To 9
        SetAlpha 0.1 * (1 - i / 10)
        Rect 0, i * 3, 960, 3, &H000000
        Rect 0, CY0 - (i + 1) * 3, 960, 3, &H000000
        Rect i * 3, 0, 3, CY0, &H000000
        Rect 960 - (i + 1) * 3, 0, 3, CY0, &H000000
    Next
    SetAlpha 0.6
    Rect 10, 10, 36, 2, &H79E0FF
    Rect 10, 10, 2, 36, &H79E0FF
    Rect 914, 10, 36, 2, &H79E0FF
    Rect 948, 10, 2, 36, &H79E0FF
    Rect 10, CY0 - 12, 36, 2, &H79E0FF
    Rect 10, CY0 - 46, 2, 36, &H79E0FF
    Rect 914, CY0 - 12, 36, 2, &H79E0FF
    Rect 948, CY0 - 46, 2, 36, &H79E0FF
    SetAlpha 1
End Sub

' DrawTape is the heading tape at the top: 70 degrees of the compass slide by under a fixed mark.
Public Sub DrawTape()
    Dim a As Integer, deg As Integer, x As Integer, lo As Integer = CInt(Int(hdg)) - 36, ink As Integer, t As String
    Plate 270, 8, 420, 32, &H2C4E78, 0.8
    For a = lo To lo + 72
        If a Mod 5 = 0 Then
            x = 480 + CInt((a - hdg) * 6)
            If x > 276 AndAlso x < 684 Then
                deg = ((a Mod 360) + 360) Mod 360
                If a Mod 15 = 0 Then
                    Rect x, 12, 1, 10, &HC8D6F4
                    t = "" & deg
                    ink = &H9AA9D0
                    If deg Mod 90 = 0 Then
                        t = Bearing(deg)
                        ink = &HFFC24A
                    ElseIf deg Mod 45 = 0 Then
                        t = Bearing(deg)
                        ink = &HDDE6F8
                    End If
                    Centered x, 22, t, ink, 14
                Else
                    Rect x, 12, 1, 5, &H6F80A8
                End If
            End If
        End If
    Next
    Triangle 474, 44, 486, 44, 480, 36, &HFFC24A
    t = "HDG " & Right("00" & CInt(hdg) Mod 360, 3)
    If Abs(AngDiff(hdgT, hdg)) > 1.5 Then t = t & "  >  " & Right("00" & CInt(hdgT), 3)
    Centered 480, 46, t, &HF2F6FF, 14
End Sub

' Fix2 rounds to hundredths, so the interpreter, Wasm and Node agree on the last digit of a sine.
Function Fix2(v As Double) As Double
    Return CInt(v * 100) / 100
End Function

' DrawDial is the compass ring: the ticks and letters turn with the heading, the amber mark on top is the ship's nose.
Public Sub DrawDial(cx As Integer, cy As Integer, r As Integer)
    Dim b As Integer, th As Double, x1 As Double, y1 As Double, x2 As Double, y2 As Double, ln As Integer, t As String, ink As Integer
    SetAlpha 0.92
    Circle cx, cy, r + 3, &H070B16
    SetAlpha 0.8
    Circle cx, cy, r + 2, &H2C4E78, False
    Circle cx, cy, r - 11, &H16223C, False
    SetAlpha 1
    For b = 0 To 350 Step 10
        th = (b - hdg) * D2R
        ln = 4
        If b Mod 30 = 0 Then ln = 8
        x1 = cx + Sin(th) * r: y1 = cy - Cos(th) * r
        x2 = cx + Sin(th) * (r - ln): y2 = cy - Cos(th) * (r - ln)
        ink = &H6F80A8
        If b Mod 90 = 0 Then ink = &HFFC24A
        Line Fix2(x1), Fix2(y1), Fix2(x2), Fix2(y2), ink
        If b Mod 90 = 0 Then
            t = Bearing(b)
            Say CInt(cx + Sin(th) * (r - 17) - 4 * Len(t) * 0.8), CInt(cy - Cos(th) * (r - 17) - 8), t, ink, 14
        End If
    Next
    th = (hdgT - hdg) * D2R
    Circle Fix2(cx + Sin(th) * (r + 3)), Fix2(cy - Cos(th) * (r + 3)), 3.2, &H79E0FF
    Triangle cx - 5, cy - r - 10, cx + 5, cy - r - 10, cx, cy - r + 2, &HFFC24A
    Centered cx, cy - 7, Right("00" & CInt(hdg) Mod 360, 3), &HF2F6FF, 14
End Sub

' DrawNet is the shield: a honeycomb over the viewscreen, brighter towards the edges, pulsing cell by cell; a change of the level
' sends a bright ring out from the middle. Amber when the level is low.
Public Sub DrawNet()
    Dim col As Integer, row As Integer, cx As Double, cy As Double, a As Double, e As Double, p As Double, rr As Double, d As Double
    Dim ink As Integer, k As Double = sh / 100, rad As Double = 27, hx As Double = 0.866 * 27, f As Double
    If sh < 1 Then Exit Sub
    ink = &H79E0FF
    If sh < 30 Then ink = &HFFB04A
    SetBlend 1
    For col = 0 To 24
        For row = 0 To 8
            cx = col * 1.5 * rad
            cy = row * 2 * hx + (col Mod 2) * hx + 6
            e = ((cx - 480) / 480) ^ 2 + ((cy - 186) / 186) ^ 2
            f = Min(Max((e - 0.12) * 0.9, 0), 1)
            p = 0.5 + 0.5 * Sin(frameNo * 0.045 + ((col * 7 + row * 13) Mod 17))
            a = k * k * (0.07 + f * (0.2 + 0.5 * p))
            If flashSh > 0 Then
                d = Sqr((cx - 480) ^ 2 + (cy - 186) ^ 2)
                rr = (1 - flashSh) * 760
                a = a + flashSh * 0.6 * Exp(-((d - rr) / 70) ^ 2)
            End If
            If a > 0.015 AndAlso cy < CY0 + 20 Then
                SetAlpha Min(a, 0.9)
                Line cx - rad / 2, cy - hx, cx + rad / 2, cy - hx, ink
                Line cx - rad, cy, cx - rad / 2, cy - hx, ink
                Line cx - rad, cy, cx - rad / 2, cy + hx, ink
            End If
        Next
    Next
    SetBlend 0
    SetAlpha 1
End Sub

' DrawWarpFx adds a glow at the vanishing point that grows with the warp factor, and a white veil when the warp changes.
Public Sub DrawWarpFx()
    Dim i As Integer, k As Double = wp / 9
    If k > 0.02 Then
        SetBlend 1
        For i = 1 To 7
            SetAlpha 0.03 * k
            Ellipse VPX, VPY, i * i * 7 * (0.5 + k), i * i * 4.2 * (0.5 + k), RGB(120, 170, 255)
        Next
        SetBlend 0
    End If
    If flashWp > 0.01 Then
        SetBlend 1
        SetAlpha flashWp * 0.12
        Rect 0, 0, 960, CY0, RGB(170, 200, 255)
        SetBlend 0
    End If
    SetAlpha 1
End Sub

' ClassOf names the kind of ship.
Function ClassOf(n As Integer) As String
    Select Case n
        Case 1: Return "courier"
        Case 2: Return "survey ship"
        Case 3: Return "cruiser"
        Case 4: Return "explorer"
        Case 5: Return "freighter"
    End Select
    Return "scout"
End Function

' DrawBracket puts target brackets around the visiting ship (its screen place is worked out in Bridge).
Sub DrawBracket()
    Dim r As Double, k As Double, x As Integer, y As Integer, s As Integer, t As String
    If hailShip = 0 OrElse Not brOn Then Exit Sub
    k = Min(hailT / 1.2, 1)
    r = Max(brR * (1 + 0.5 * (1 - k)), 16)
    x = CInt(brX): y = CInt(brY): s = CInt(r)
    SetAlpha 0.9 * k
    Rect x - s, y - s, 16, 2, &H8DF0C0
    Rect x - s, y - s, 2, 16, &H8DF0C0
    Rect x + s - 16, y - s, 16, 2, &H8DF0C0
    Rect x + s - 2, y - s, 2, 16, &H8DF0C0
    Rect x - s, y + s - 2, 16, 2, &H8DF0C0
    Rect x - s, y + s - 16, 2, 16, &H8DF0C0
    Rect x + s - 16, y + s - 2, 16, 2, &H8DF0C0
    Rect x + s - 2, y + s - 16, 2, 16, &H8DF0C0
    t = UCase(ShipName(hailShip)) & "  " & CInt(brD * 8) & " km"
    Centered x, Min(y + s + 6, CY0 - 22), t, &H8DF0C0, 14
    SetAlpha 1
End Sub

' DrawComm opens the comm panel on the left while a ship is hailed: its name, its class, a signal meter and the reply, typed out.
Public Sub DrawComm()
    Dim h As Integer, i As Integer, n As Integer, t As String, y As Integer, cut As Integer, ink As Integer, a As Double
    If hailShip = 0 Then Exit Sub
    a = Min(Max((hailT - 0.1) / 0.3, 0), 1)
    If hailT > 9.2 Then a = Max(1 - (hailT - 9.2) / 0.6, 0)
    If a <= 0 Then Exit Sub
    h = CInt(150 * EaseOut(a))
    SetAlpha 0.9 * a
    Rect 16, 56, 338, h, &H060A16
    SetAlpha 0.8 * a
    Rect 16, 56, 338, h, &H2C4E78, False
    SetAlpha 0.07 * a
    For i = 0 To h Step 4
        Rect 17, 57 + i, 336, 1, &HFFFFFF
    Next
    If h < 150 Then
        SetAlpha 1
        Exit Sub
    End If
    SetAlpha a
    If hailT < 1.7 Then
        t = "OPENING CHANNEL" & Left("...", 1 + (frameNo \ 8) Mod 3)
        ink = &HFFC24A
    Else
        t = "CHANNEL OPEN"
        ink = &H8DF0C0
    End If
    Circle 32, 72, 4, ink
    Say 44, 64, t, ink, 14
    Say 28, 86, UCase(ShipName(hailShip)), &HF2F6FF, 26
    Say 30, 118, ClassOf(hailShip), &H9AA9D0, 15
    For i = 0 To 4
        n = 4 + CInt(Abs(Sin(frameNo * 0.21 + i * 1.3)) * 14)
        If hailT < 1.7 Then n = 3
        Rect 300 + i * 8, 100 - n, 5, n, ink
    Next
    If hailT > 1.7 Then
        n = Min(CInt((hailT - 1.7) * 32), Len(commText))
        t = Left(commText, n)
        y = 142
        Do While t <> "" AndAlso y < 196
            cut = 33
            If Len(t) > 33 Then
                Do While cut > 1 AndAlso Mid(t, cut, 1) <> " "
                    cut = cut - 1
                Loop
                If cut <= 1 Then cut = 33
            Else
                cut = Len(t) + 1
            End If
            Say 28, y, Left(t, cut - 1), &HF2F6FF, 15
            t = Mid(t, cut + 1)
            y = y + 19
        Loop
    End If
    If brOn Then
        SetAlpha 0.3 * a
        Line 354, 130, brX - brR, brY, &H8DF0C0
    End If
    SetAlpha 1
End Sub

' DrawHud draws every overlay in order.
Public Sub DrawHud()
    DrawWarpFx
    DrawNet
    DrawBezel
    DrawBracket
    DrawComm
    DrawTape
End Sub
