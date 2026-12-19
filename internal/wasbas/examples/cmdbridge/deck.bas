' deck.bas - the console at the bottom of the picture (rows 372 to 540): the transcript log, the input line with its
' cursor, the source chips (TYPED or VOICE, VERB or AI), the call chips of the last order, the warp and shield gauges and the
' confidence meter. It keeps the state that the other modules set and only draws; it never acts.
Import Bridge
Public Const LOGW = 62
Public Const LOGKEEP = 40
Public Const CY0 = 372
Public Dim logT(LOGKEEP - 1) As String
Public Dim logK(LOGKEEP - 1) As Integer
Public Dim logF(LOGKEEP - 1) As Integer
Public Dim logN As Integer
Public Dim frameNo As Integer
Public Dim srcWay As Integer, srcFrom As Integer
Public Dim callA As String, callB As String, callBad As Boolean
Public Dim conf As Double, confOn As Boolean
Public Dim saidT As String, saidF As Integer
Public Dim banner As String, micNote As String
Public Dim micOn As Boolean, micLvl As Double

' Plate draws a dark rounded-looking panel with a thin edge and a light top line.
Public Sub Plate(x As Integer, y As Integer, w As Integer, h As Integer, edge As Integer, a As Double)
    SetAlpha a
    Rect x, y, w, h, &H060A16
    SetAlpha 0.7
    Rect x, y, w, h, edge, False
    SetAlpha 0.16
    Rect x + 1, y + 1, w - 2, 2, &HFFFFFF
    SetAlpha 1
End Sub

' Say draws text with a soft shadow.
Public Sub Say(x As Integer, y As Integer, text As String, ink As Integer, sz As Integer)
    TextSize sz
    SetAlpha 0.55
    DrawText x + 1, y + 1, text, &H000000
    SetAlpha 1
    DrawText x, y, text, ink
End Sub

' Chip draws a label on an opaque dark plate with a thin outline in the ink colour; it returns the width.
Public Function Chip(x As Integer, y As Integer, text As String, ink As Integer, bg As Integer, sz As Integer) As Integer
    Dim w As Integer = CInt(Len(text) * sz * 0.6) + 14, h As Integer = sz + 9
    SetAlpha 0.94
    Rect x, y, w, h, bg
    SetAlpha 0.7
    Rect x, y, w, h, ink, False
    SetAlpha 1
    TextSize sz
    DrawText x + 7, y + 4, text, ink
    Return w
End Function

' Tell adds a line to the transcript, cut at word ends. Kinds: 0 info, 1 typed, 2 ship reply, 3 refused, 4 heard, 5 AI.
Public Sub Tell(text As String, kind As Integer)
    Dim rest As String = text, cut As Integer
    Do While Len(rest) > LOGW
        cut = LOGW + 1
        Do While cut > 1 AndAlso Mid(rest, cut, 1) <> " "
            cut = cut - 1
        Loop
        If cut <= 1 Then
            Push Left(rest, LOGW), kind
            rest = Mid(rest, LOGW + 1)
        Else
            Push Left(rest, cut - 1), kind
            rest = Mid(rest, cut + 1)
        End If
    Loop
    Push rest, kind
End Sub

Sub Push(t As String, kind As Integer)
    Dim i As Integer
    If logN >= LOGKEEP Then
        For i = 1 To LOGKEEP - 1
            logT(i - 1) = logT(i): logK(i - 1) = logK(i): logF(i - 1) = logF(i)
        Next
        logN = LOGKEEP - 1
    End If
    logT(logN) = t: logK(logN) = kind: logF(logN) = frameNo
    logN = logN + 1
End Sub

Function LogInk(k As Integer) As Integer
    Select Case k
        Case 1: Return &H79E0FF
        Case 2: Return &HF2F6FF
        Case 3: Return &HFFC24A
        Case 4: Return &HFF8AE0
        Case 5: Return &HB6A0FF
    End Select
    Return &H8D9BC0
End Function

' DrawBar draws a gauge: a dark track and a filled part (0 to 1) with a lit end.
Sub DrawBar(x As Integer, y As Integer, w As Integer, h As Integer, v As Double, ink As Integer)
    Dim f As Integer = CInt(w * Min(Max(v, 0), 1))
    Rect x, y, w, h, &H0E1526
    If f > 0 Then
        SetAlpha 0.85
        Rect x, y, f, h, ink
        SetAlpha 0.9
        Rect x + f - 2, y, 2, h, &HFFFFFF
    End If
    SetAlpha 0.5
    Rect x, y, w, h, ink, False
    SetAlpha 1
End Sub

' DrawGauges draws the warp ladder (nine lamps) and the shield bar.
Sub DrawGauges()
    Dim i As Integer, c As Integer, lit As Double
    Say 660, 466, "WARP " & CInt(wpT), &HDDE6F8, 13
    For i = 1 To 9
        lit = Min(Max(wp - (i - 1), 0), 1)
        c = &H1A2440
        Rect 660 + (i - 1) * 20, 484, 17, 10, c
        If lit > 0 Then
            SetAlpha lit
            Rect 660 + (i - 1) * 20, 484, 17, 10, RGB(80 + i * 18, 210 - i * 8, 255 - i * 10)
            SetAlpha 1
        End If
    Next
    Say 660, 502, "SHIELDS " & CInt(shT) & " %", &HDDE6F8, 13
    c = &H79E0FF
    If sh < 30 Then c = &HFFB04A
    DrawBar 660, 520, 176, 10, sh / 100, c
End Sub

' DrawChips shows how the last line was read and the calls it made.
Sub DrawChips()
    Dim w As Integer = 0, x As Integer = 660
    If srcFrom = 1 Then
        w = Chip(x, 380, "VOICE", &HFF8AE0, &H2A0C26, 13)
    ElseIf srcWay > 0 Then
        w = Chip(x, 380, "TYPED", &H9AA9D0, &H10162A, 13)
    End If
    If srcWay = 1 Then Chip x + w + 6, 380, "VERB", &H8DF0C0, &H0B2A20, 13
    If srcWay = 2 Then Chip x + w + 6, 380, "AI", &HB6A0FF, &H1E1440, 13
    If srcWay = 0 AndAlso srcFrom = 0 Then Chip x, 380, "READY", &H7F8FB0, &H10162A, 13
    If callA <> "" Then
        If callBad Then Chip x, 408, callA, &HFFC24A, &H3A2608, 13 Else Chip x, 408, callA, &H79E0FF, &H082432, 13
    End If
    If callB <> "" Then Chip x, 434, callB, &H79E0FF, &H082432, 13
End Sub

' DrawConf shows the model's confidence as a small meter. It is for display only and never decides anything.
Sub DrawConf()
    Say 856, 484, "AI confidence", &H9AA9D0, 12
    DrawBar 856, 500, 88, 8, conf, &HB6A0FF
    Say 856, 512, "display only", &H7F8FB0, 12
    If Not confOn Then
        SetAlpha 0.6
        Rect 857, 501, 86, 6, &H0E1526
        SetAlpha 1
    End If
End Sub

' DrawInput draws the input line: what is being typed, or what was just heard, or a quiet hint.
Sub DrawInput(inp As String, thinking As Boolean)
    Dim s As String = inp, x As Integer = 40, w As Integer
    Plate 16, 500, 628, 32, &H2C4E78, 0.95
    Say 26, 507, ">", &H79E0FF, 18
    If saidF > 0 Then
        w = Chip(40, 505, "VOICE", &HFF8AE0, &H2A0C26, 13) + 8
        Say 40 + w, 507, "SAID " & saidT, &HFF8AE0, 18
    ElseIf thinking Then
        Say x, 509, "reading" & Left("...", 1 + (frameNo \ 12) Mod 3), &HB6A0FF, 16
    ElseIf s = "" Then
        Say x, 510, "type an order, e.g. warp 5 or hail the nautilus   F1 help", &H5F6E94, 14
        If (frameNo \ 30) Mod 2 = 0 Then Rect x - 2, 508, 2, 18, &H79E0FF
    Else
        If Len(s) > 50 Then s = Right(s, 50)
        Say x, 507, s, &HF2F6FF, 18
        If (frameNo \ 30) Mod 2 = 0 Then Rect x + CInt(Len(s) * 10.8), 508, 2, 18, &H79E0FF
    End If
End Sub

' DrawLog draws the last six lines of the transcript; a new line fades in.
Sub DrawLog()
    Dim i As Integer, y As Integer = 382, first As Integer = Max(logN - 6, 0), a As Double
    For i = first To logN - 1
        a = Min(0.35 + (frameNo - logF(i)) / 14, 1)
        SetAlpha a
        Say 20, y, logT(i), LogInk(logK(i)), 15
        y = y + 19
    Next
    SetAlpha 1
End Sub

' DrawConsole draws the whole console. ft is the frame number, thinking is True while the model reads a part.
Public Sub DrawConsole(ft As Integer, inp As String, thinking As Boolean)
    Dim i As Integer
    frameNo = ft
    For i = 0 To 14
        SetAlpha 0.07 * (1 - i / 15)
        Rect 0, CY0 - 15 + i, 960, 1, &H000000
    Next
    SetAlpha 1
    Rect 0, CY0, 960, 168, &H070B16
    SetAlpha 0.8
    Rect 0, CY0, 960, 2, &H2C4E78
    SetAlpha 0.25
    Rect 0, CY0 + 2, 960, 8, &H1A3A66
    SetAlpha 1
    Rect 646, CY0 + 8, 1, 152, &H16223C
    Rect 846, CY0 + 8, 1, 152, &H16223C
    DrawLog
    DrawInput inp, thinking
    DrawChips
    DrawGauges
    DrawConf
End Sub
