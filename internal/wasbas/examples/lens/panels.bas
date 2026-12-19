' panels.bas - everything around the lens: the picture strip on the left, the header chips, the list "what the model
' thinks" with its display-only score meters, the score slider, the key box, the short notices and the help page.
Import Store
Import Ui
Import Work
Public Dim note As String, noteT As Double

Public Sub Notify(msg As String)
    note = msg
    noteT = tt + 3.4
End Sub

Public Sub DrawNote()
    Dim w As Integer, a As Double = Clamp01((noteT - tt) / 0.4)
    If a <= 0 OrElse note = "" Then Exit Sub
    w = CInt(Len(note) * 9) + 24
    SetAlpha a
    Plate LX + (LW - w) \ 2, LY + LH - 76, w, 30, AC
    Say LX + (LW - w) \ 2 + 12, LY + LH - 69, note, &HFFFFFF, 15
    SetAlpha 1
End Sub

Public Function TileY(i As Integer) As Integer
    Return 56 + i * 52
End Function

' DrawStrip draws the title and one tile per picture and the camera. Each thumbnail keeps its proportions.
Public Sub DrawStrip()
    Dim i As Integer, y As Integer, h As Integer, sc As Double, w As Double, ht As Double, ink As Integer, live As Boolean
    Say 8, 2, "LENS", &HFFFFFF, 30
    Say 10, 36, "8 pictures", DIM1, 14
    For i = 0 To CAMS
        y = TileY(i)
        Rect 8, y, 108, 48, &H0A0E1C
        If i = sel Then
            SetAlpha 0.16 + 0.05 * Sin(tt * 3)
            Rect 8, y, 108, 48, AC
            SetAlpha 0.95
            Rect 8, y, 108, 48, AC, False
            SetAlpha 1
        Else
            SetAlpha 0.4
            Rect 8, y, 108, 48, &H2A3358, False
            SetAlpha 1
        End If
        If i = sel Then ink = AC Else ink = DIM1
        If i < NP Then
            Say 13, y + 15, "" & (i + 1), ink, 14
            h = pImg(i)
            sc = Min(82 / pW(i), 40 / pH(i))
            w = pW(i) * sc: ht = pH(i) * sc
            If i = sel Then SetAlpha 1 Else SetAlpha 0.7
            DrawImage h, 29 + (82 - w) / 2, y + 4 + (40 - ht) / 2, w, ht
            SetAlpha 1
            live = srcO(i) + srcT(i) + srcS(i) > 0
            If live Then Circle 108, y + 7, 3, MINT
        Else
            Say 14, y + 8, "CAMERA", ink, 14
            Say 14, y + 26, "key C", DIM1, 14
            Rect 80, y + 14, 24, 18, ink, False
            Rect 86, y + 10, 10, 4, ink
            Circle 92, y + 23, 5, ink, False
            If CamLive() Then Circle 108, y + 7, 3, MINT
        End If
    Next
End Sub

' DrawModel is the model chip: AI ON DEMAND before anything is asked, AI LOADING n %, AI READY, or the banner after
' the model turned out to be missing (error 92).
Public Sub DrawModel()
    Dim s As String, x As Integer, w As Integer
    If banner <> "" Then
        s = banner
    ElseIf AiReady() Then
        s = "AI READY"
    ElseIf Not asked Then
        s = "AI ON DEMAND"
    Else
        s = "AI LOADING " & CInt(AiProgress() * 100) & " %"
    End If
    w = CInt(Len(s) * 8.4) + 14
    x = LX + LW - w
    If banner <> "" Then
        Chip x, 6, s, AMB, &H3A2608, 14
    ElseIf AiReady() Then
        Chip x, 6, s, MINT, &H0B2A20, 14
    ElseIf Not asked Then
        Chip x, 6, s, &HB8B0A0, &H1E1A14, 14
    Else
        Chip x, 6, s, AC, &H08303C, 14
    End If
    If descLang <> "" Then Chip x - 8 - 73, 6, "LANG " & UCase(descLang), AC, &H08303C, 14
End Sub

Sub PartChip(x As Integer, k As String, lab As String, lit As Boolean)
    If lit Then Chip x, 28, k & " " & lab, AC, &H08303C, 14 Else Chip x, 28, k & " " & lab, &H5A6488, &H0C1024, 14
End Sub

Public Sub DrawHeader()
    If banner = "" Then Say LX, 8, "Reads printed text, guesses the rest", INK, 16
    Say LX, 30, "mirage vision model, on this device", DIM1, 14
    DrawModel
    PartChip LX + LW - 239, "1", "OBJECTS", lyO
    PartChip LX + LW - 239 + 102, "2", "TEXT", lyT
    PartChip LX + LW - 239 + 102 + 76, "3", "SCENE", lyS
End Sub

Function Sc2(v As Integer) As String
    Return (v \ 100) & "." & Right("0" & (v Mod 100), 2)
End Function

' DrawList lists the visible objects by score under the label "what the model thinks". The meters are display only.
Public Sub DrawList()
    Dim nv As Integer = NVis(sel), i As Integer, k As Integer, y As Integer, nm As String, hid As Integer
    Plate RX, 54, RW, 290, &H5A6AB0
    Say RX + 10, 59, "WHAT THE MODEL THINKS", AMB, 14
    Say RX + 10, 77, "names are guesses,", DIM1, 14
    Say RX + 10, 92, "meters: display only", DIM1, 14
    If Not lyO Then
        Say RX + 10, 128, "Object layer is off.", DIM1, 15
        Say RX + 10, 148, "Press 1 to show it.", DIM1, 15
        Exit Sub
    End If
    For i = 0 To nv - 1
        k = sel * MAXO + i
        y = 108 + i * 18
        If i = selObj Then
            SetAlpha 0.18 + 0.06 * Sin(tt * 5)
            Rect RX + 4, y - 1, RW - 8, 18, hue(i Mod 12)
            SetAlpha 1
        End If
        Rect RX + 6, y, 3, 16, hue(i Mod 12)
        nm = oName(k)
        If Len(nm) > 12 Then nm = Left(nm, 11) & "."
        Say RX + 13, y, "" & (i + 1), hue(i Mod 12), 15
        Say RX + 40, y - 1, nm, INK, 15
        Meter RX + 150, y + 5, 52, 6, oSc(k) / 100, hue(i Mod 12)
    Next
    hid = oCnt(sel) - nv
    If nv = 0 Then
        If sel = CAMS AndAlso srcO(sel) = 0 Then
            Say RX + 10, 128, "Nothing described yet.", DIM1, 15
        ElseIf oCnt(sel) = 0 Then
            Say RX + 10, 128, "Nothing found.", DIM1, 15
        Else
            Say RX + 10, 128, "All entries are below the slider.", DIM1, 14
        End If
    End If
    If selObj >= 0 AndAlso selObj < nv Then
        k = sel * MAXO + selObj
        nm = Left(oName(k), 14) & " " & dot & " " & Sc2(oSc(k))
        Say RX + 10, 326, nm, &HFFFFFF, 14
    ElseIf hid > 0 Then
        Say RX + 10, 326, hid & " hidden below " & Sc2(thr), DIM1, 14
    End If
End Sub

' DrawSlider is the score slider: it only hides entries below the value, 0.30 to 0.90 in steps of 0.05.
Public Sub DrawSlider()
    Dim i As Integer, x As Integer
    Plate RX, 350, RW, 56, &H5A6AB0
    Say RX + 10, 354, "SCORE FROM " & Sc2(thr), AC, 14
    For i = 0 To 12
        x = RX + 14 + i * 15
        SetAlpha 0.5
        Line x, 369, x, 375, DIM1
        SetAlpha 1
    Next
    Rect RX + 14, 371, 181, 2, &H2A3358
    x = RX + 14 + (thr - 30) \ 5 * 15
    Rect RX + 14, 371, x - RX - 14, 2, AC
    Circle x, 372, 6, AC
    Circle x, 372, 2.5, &H070A14
    Say RX + 10, 386, "hides entries only", DIM1, 14
End Sub

Sub KeyRow(y As Integer, k As String, d As String)
    Say RX + 10, y, k, AMB, 14
    Say RX + 104, y, d, DIM1, 14
End Sub

Public Sub DrawKeys()
    Plate RX, 412, RW, 118, &H3A4580
    If sel = CAMS Then
        KeyRow 417, "SPACE", "snapshot"
        KeyRow 432, "A", "auto mode"
        KeyRow 447, "C", "camera off"
    Else
        KeyRow 417, "LEFT/RIGHT", "picture"
        KeyRow 432, "ENTER", "describe"
        KeyRow 447, "C", "camera"
    End If
    KeyRow 462, "UP/DOWN", "pick object"
    KeyRow 477, "1 2 3", "layers"
    KeyRow 492, "S", "score"
    KeyRow 507, "H", "all keys"
End Sub
