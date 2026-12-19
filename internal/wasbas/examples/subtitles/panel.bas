' panel.bas - everything around the film and the timeline: chips (small labels on opaque plates), the clip cards of the
' left rail, the Compare panel, the key box, the model chip and the short notices.
Import Clips
Public Dim note As String, noteT As Double

' Chip draws a label on an opaque dark plate with a thin outline in the ink colour; it returns the width.
Public Function Chip(x As Integer, y As Integer, text As String, ink As Integer, bg As Integer, sz As Integer) As Integer
    Dim w As Integer = CInt(Len(text) * sz * 0.6) + 14, h As Integer = sz + 9
    SetAlpha 0.93
    Rect x, y, w, h, bg
    SetAlpha 0.6
    Rect x, y, w, h, ink, False
    SetAlpha 1
    TextSize sz
    DrawText x + 7, y + 4, text, ink
    Return w
End Function

Public Sub Plate(x As Integer, y As Integer, w As Integer, h As Integer, edge As Integer)
    Rect x, y, w, h, &H090C1C
    SetAlpha 0.6
    Rect x, y, w, h, edge, False
    SetAlpha 0.14
    Rect x + 1, y + 1, w - 2, 2, &HFFFFFF
    SetAlpha 1
End Sub

Public Sub Say(x As Integer, y As Integer, text As String, ink As Integer, sz As Integer)
    TextSize sz
    SetAlpha 0.5
    DrawText x + 1, y + 1, text, &H000000
    SetAlpha 1
    DrawText x, y, text, ink
End Sub

' Notify shows a short notice over the film for about three seconds of the demo clock.
Public Sub Notify(msg As String, now As Double)
    note = msg
    noteT = now + 3.2
End Sub

Public Sub DrawNote(now As Double, c As Integer)
    Dim w As Integer, a As Double = Clamp01((noteT - now) / 0.4)
    If a <= 0 OrElse note = "" Then Exit Sub
    w = CInt(Len(note) * 9.6) + 20
    SetAlpha a
    Plate FX + (FW - w) \ 2, FY + 86, w, 30, colA(c)
    Say FX + (FW - w) \ 2 + 10, FY + 93, note, &HFFFFFF, 16
    SetAlpha 1
End Sub

' DrawModel is the model chip: AI ON DEMAND before anything is asked, AI LOADING n %, AI READY, or the banner after
' the model turned out to be missing (error 92).
Public Sub DrawModel(modelReady As Boolean, progress As Double, asked As Boolean, banner As String)
    Dim s As String, x As Integer
    If banner <> "" Then
        x = FX + FW - 14 - CInt(Len(banner) * 8.4) - 14
        Chip x, FY + 10, banner, &HFFC860, &H3A2608, 14
    ElseIf modelReady Then
        s = "  AI READY"
        x = FX + FW - 14 - CInt(Len(s) * 8.4) - 14
        Chip x, FY + 10, s, &H8DF0C0, &H0B2A20, 14
        Circle x + 11, FY + 23, 2.5, &H8DF0C0
    ElseIf Not asked Then
        s = "AI ON DEMAND"
        x = FX + FW - 14 - CInt(Len(s) * 8.4) - 14
        Chip x, FY + 10, s, &HB8B0A0, &H1E1A14, 14
    Else
        s = "AI LOADING " & CInt(progress * 100) & " %"
        x = FX + FW - 14 - CInt(Len(s) * 8.4) - 14
        Chip x, FY + 10, s, &H7AE8FF, &H08303C, 14
    End If
End Sub

' DrawBadge puts the language of the card in the top left of the film, with its credit line below.
Public Sub DrawBadge(c As Integer, touring As Boolean)
    Dim w As Integer
    Say FX + 14, FY + 8, UCase(cLang(c)), colA(c), 28
    Say FX + 14 + CInt(Len(cLang(c)) * 16.8) + 12, FY + 16, cName(c), &HDDE4F8, 18
    Chip FX + 14, FY + 44, cCredit(c), &HC8D0EA, &H0C1024, 14
    If touring Then
        w = CInt(Len("TOUR  ANY KEY STOPS") * 8.4) + 14
        Chip FX + FW - 14 - w, FY + 44, "TOUR  ANY KEY STOPS", &H7AE8FF, &H08303C, 14
    End If
End Sub

' DrawRail draws the title and one card per clip; the selected card glows in its own colour.
Public Sub DrawRail(sel As Integer, t As Double, nCards As Integer)
    Dim i As Integer, y As Integer, s As String, ink As Integer
    Say 12, 10, "SUBTITLE STUDIO", &HFFFFFF, 18
    Say 12, 33, "seven languages", &H9AA6D0, 14
    For i = 0 To nCards - 1
        y = 56 + i * 55
        Rect 12, y, 184, 50, &H0A0E1C
        If i = sel Then
            SetAlpha 0.2 + 0.05 * Sin(t * 3)
            Rect 12, y, 184, 50, colM(i)
            SetAlpha 0.9
            Rect 12, y, 184, 50, colA(i), False
            SetAlpha 1
        Else
            SetAlpha 0.35
            Rect 12, y, 184, 50, &H2A3358, False
            SetAlpha 1
        End If
        Rect 12, y, 5, 50, colA(i)
        Say 26, y + 6, UCase(cLang(i)) & "  " & cName(i), &HEEF2FF, 16
        ink = &H8FA0D8
        If aState(i) = 0 Then
            If i = YOU Then s = "recorded" Else s = "prepared"
        ElseIf aState(i) = 1 Then
            s = "queued"
        ElseIf aState(i) = 2 Then
            s = "transcribing ..."
            ink = &H7AE8FF
        ElseIf aState(i) = 3 Then
            If i = YOU Then s = "AI heard it" Else s = "AI " & CInt(aMatch(i)) & " % match"
            ink = &H8DF0C0
        Else
            s = "AI failed"
            ink = &HFFC860
        End If
        If aState(i) = 2 Then Circle 31, y + 36, 3 + Sin(t * 8), &H7AE8FF Else Circle 31, y + 36, 3, ink
        Say 40, y + 29, s, ink, 14
    Next
End Sub

Sub Cell(x As Integer, y As Integer, k As String, d As String)
    TextSize 14
    DrawText x, y, k, &HFFD070
    DrawText x + CInt((Len(k) + 1) * 8.4), y, d, &H9AA6D0
End Sub

' DrawKeys is the key box in the bottom right.
Public Sub DrawKeys(hint As String)
    Plate 656, 424, 292, 108, &H3A4580
    Cell 666, 433, "UP/DOWN", "clip"
    Cell 812, 433, "SPACE", "play/stop"
    Cell 666, 452, "LEFT/RIGHT", "word"
    Cell 812, 452, "H", "help"
    Cell 666, 471, "T", "AI this clip"
    Cell 812, 471, "A", "all clips"
    Cell 666, 490, "R", "record"
    Cell 812, 490, "L", "hint " & hint
    Cell 666, 509, "M", "measure"
End Sub

' DrawCompare is the Compare panel: how close the AI words are to the prepared ones. The probability is a display
' value only, never a filter.
Public Sub DrawCompare(c As Integer, aiOff As Boolean)
    Dim k As Integer, s As String, pair As String, s2 As String, x As Integer = FX, y As Integer = 420
    Plate x, y, 440, 112, colM(c)
    Say x + 10, y + 5, "COMPARE", colA(c), 15
    Say x + 100, y + 5, "prepared subtitles and AI words", &H8FA0D8, 15
    If aState(c) <> 3 Then
        If aiOff Then
            Say x + 10, y + 34, "AI model not available: prepared subtitles", &HFFC860, 15
        Else
            Say x + 10, y + 34, "Press T to transcribe this clip", &HDDE4F8, 15
            Say x + 10, y + 54, "and compare its words with the prepared ones.", &H9AA6D0, 15
        End If
        Exit Sub
    End If
    If c = YOU Then
        Say x + 10, y + 34, "Language " & aLang(c) & "   words " & aN(c) & "   " & CInt(aMs(c)) & " ms", &HDDE4F8, 15
        Say x + 10, y + 54, "Your recording has no printed text to compare with.", &H9AA6D0, 15
        Exit Sub
    End If
    Say x + 10, y + 24, "Word match " & CInt(aMatch(c)) & " %   Offset " & CInt(aOff(c)) & " ms   Language " & aLang(c), &HDDE4F8, 15
    Say x + 10, y + 42, "Probability " & CInt(aProb(c) * 100) / 100, &HDDE4F8, 15
    Rect x + 190, y + 46, 110, 8, &H1A2240
    Rect x + 190, y + 46, CInt(110 * Clamp01(aProb(c))), 8, &H8DF0C0
    Say x + 310, y + 42, "display only", &H9AA6D0, 15
    If nDiff(c) = 0 Then
        Say x + 10, y + 63, "No differing words.", &H8DF0C0, 15
        Exit Sub
    End If
    Say x + 10, y + 60, "Differs (printed -> heard)", &H9AA6D0, 15
    s = "": s2 = ""
    For k = 0 To nDiff(c) - 1
        pair = dRef(c * 4 + k) & " -> " & dHyp(c * 4 + k)
        If s2 = "" AndAlso Len(s) + Len(pair) + 2 <= 46 Then
            If Len(s) > 0 Then s = s & "  "
            s = s & pair
        ElseIf Len(s2) + Len(pair) + 2 <= 46 Then
            If Len(s2) > 0 Then s2 = s2 & "  "
            s2 = s2 & pair
        End If
    Next
    Say x + 10, y + 77, s, &HFFBE46, 15
    Say x + 10, y + 94, s2, &HFFBE46, 15
End Sub
