' lens.bas - the parser lens (what the parser understood), the top chips over the painting and the help page.
' The lens keeps the last two parts of the line: the sentence with the words coloured by what the word table
' sees in them, the call chip (the model's tool call, or the table's action), and what the program made of it.
' Without a clock the animations run on the frame counter, so they look the same in every host.
Import Words
Import World
Import Parser
Import Hud
Public lensN As Integer
Public lRej As Integer
Public lConf As Double
Public lWhy As String
Dim lTxt(1) As String
Dim lCls(1) As String
Dim lSrc(1) As Integer
Dim lChip(1) As String
Dim lMore(1) As Integer
Dim lRes(1) As String
Dim lDrop(1) As String

Public Sub LensClear()
    lensN = 0: lRej = 0: lConf = 0: lWhy = ""
End Sub

' LensBegin starts an entry for a part; with two entries on show the older one makes room.
Public Sub LensBegin(part As String)
    Dim e As Integer, s As String = Trim(part), w As String, at As Integer
    If lensN = 2 Then
        lTxt(0) = lTxt(1): lCls(0) = lCls(1): lSrc(0) = lSrc(1): lChip(0) = lChip(1): lMore(0) = lMore(1): lRes(0) = lRes(1): lDrop(0) = lDrop(1)
    Else
        lensN = lensN + 1
    End If
    e = lensN - 1
    If Len(s) > 84 Then s = Left(s, 83) & "…"
    lTxt(e) = s: lCls(e) = "": lSrc(e) = 0: lChip(e) = "": lMore(e) = 0: lRes(e) = "": lDrop(e) = ""
    Do While s <> ""
        at = InStr(1, s, " ")
        If at = 0 Then w = s: s = "" Else w = Left(s, at - 1): s = Mid(s, at + 1)
        lCls(e) = lCls(e) & Mid("0123", WordClass(w) + 1, 1)
    Loop
    lRej = 0: lConf = 0: lWhy = ""
End Sub

' LensChip sets the call chip of the newest entry (more = how many further calls ran).
Public Sub LensChip(chip As String, more As Integer)
    lChip(lensN - 1) = chip: lMore(lensN - 1) = more
End Sub

' LensDrop marks the call chip of the newest entry as dropped: the model made a call, but it did nothing. why is the
' short reason shown under the chip.
Public Sub LensDrop(why As String)
    lDrop(lensN - 1) = why
End Sub

' LensDone sets the source (1 verb table, 2 AI, 3 AI, then the table) and the resolved actions.
Public Sub LensDone(src As Integer, res As String)
    lSrc(lensN - 1) = src: lRes(lensN - 1) = res
End Sub

Function WordInk(c As String) As Integer
    Select Case c
        Case "1"
            Return &HF0A040
        Case "2"
            Return &HFFE27A
        Case "3"
            Return &H78DCF4
    End Select
    Return &H9A8E72
End Function

' DrawWords writes the sentence word by word in the colours of lCls, wrapped at 29 letters over at most maxLines
' lines; what does not fit ends with an ellipsis. It returns the number of lines used.
Function DrawWords(x As Integer, y As Integer, s As String, cls As String, maxLines As Integer) As Integer
    Dim at As Integer, w As String, i As Integer = 1, col As Integer, ln As Integer = 1
    TextSize 11
    Do While s <> ""
        at = InStr(1, s, " ")
        If at = 0 Then w = s: s = "" Else w = Left(s, at - 1): s = Mid(s, at + 1)
        If col > 0 AndAlso col + Len(w) > 29 Then
            If ln >= maxLines Then
                DrawText x + CInt(col * 6.6), y + (ln - 1) * 13, "…", &H9A8E72
                Return ln
            End If
            ln = ln + 1: col = 0
        End If
        DrawText x + CInt(col * 6.6), y + (ln - 1) * 13, w, WordInk(Mid(cls, i, 1))
        col = col + Len(w) + 1
        i = i + 1
    Loop
    Return ln
End Function

Function SrcText(src As Integer, busy As Boolean, ft As Integer) As String
    If busy Then Return "AI " & Left("...", 1 + (ft \ 4) Mod 3)
    Select Case src
        Case 1
            Return "VERB TABLE"
        Case 2
            Return "AI"
        Case 3
            Return "AI, THEN VERB TABLE"
    End Select
    Return "-"
End Function

' DrawLens paints the panel at the right of the log.
Public Sub DrawLens(ft As Integer, busy As Boolean)
    Dim x0 As Integer = 418, y0 As Integer = 294, e As Integer, y As Integer, w As Integer, a As Double
    Rect x0, y0, 214, 184, &H17110B
    Rect x0, y0, 214, 184, BRASSDIM, False
    Rect x0 + 3, y0 + 3, 208, 178, &H3A2C14, False
    a = 0.5 + 0.5 * Sin(ft * 0.12)
    Circle x0 + 17, y0 + 17, 7, BRASS, False
    Circle x0 + 17, y0 + 17, 6, &H1C2A30
    SetAlpha 0.25 + 0.4 * a
    Circle x0 + 15, y0 + 15, 2.4, &HFFFFFF
    SetAlpha 1
    LineWidth 2
    Line x0 + 22, y0 + 22, x0 + 29, y0 + 29, BRASS
    LineWidth 1
    TextSize 12
    DrawText x0 + 36, y0 + 11, "PARSER LENS", BRASS
    TextSize 10
    DrawText x0 + 10, y0 + 36, "SOURCE", &H8A7C5C
    If lensN > 0 Then
        e = lensN - 1
        Dim ink As Integer = &HFFC860, bg As Integer = &H3A2608
        If busy OrElse lSrc(e) >= 2 Then ink = &H7AE8FF: bg = &H08303C
        If lSrc(e) = 0 AndAlso Not busy Then ink = &H9A8E72: bg = &H1E1A14
        Chip x0 + 58, y0 + 30, SrcText(lSrc(e), busy, ft), ink, bg, 11
    Else
        Chip x0 + 58, y0 + 30, "-", &H9A8E72, &H1E1A14, 11
    End If
    Dim n As Integer, ml As Integer = 1, ct As String, room As Integer, rs As String
    If lensN = 1 Then ml = 3
    y = y0 + 52
    For e = 0 To lensN - 1
        n = DrawWords(x0 + 10, y, lTxt(e), lCls(e), ml)
        y = y + n * 13 + 1
        If lChip(e) <> "" Then
            ' the chip must stay inside the panel (194 pixels, 6 per letter and 14 of plate): longer calls end with an ellipsis
            ct = lChip(e)
            room = 30
            If lMore(e) > 0 Then room = 25
            If Len(ct) > room Then ct = Left(ct, room - 1) & "…"
            If lDrop(e) <> "" Then
                w = Chip(x0 + 10, y, ct, &HB0A47E, &H17120D, 10)
            Else
                w = Chip(x0 + 10, y, ct, &H8DF0C0, &H0B2A20, 10)
            End If
            If lMore(e) > 0 Then TextSize 10: DrawText x0 + 10 + w + 4, y + 4, "+" & lMore(e), &H8DF0C0
            y = y + 19
            ' a dropped call is dimmed and says why (the newest entry); the older one marks it in its result line
            If lDrop(e) <> "" AndAlso e = lensN - 1 Then TextSize 10: DrawText x0 + 10, y, "dropped: " & lDrop(e), &HD89070: y = y + 12
        End If
        rs = lRes(e)
        If lDrop(e) <> "" Then
            If rs = "" Then rs = "nothing matched"
            If e < lensN - 1 Then rs = "(dropped) " & rs
        End If
        If rs <> "" Then
            If Len(rs) > 30 Then rs = Left(rs, 29) & "…"
            TextSize 10: DrawText x0 + 10, y, "= " & rs, &HB8A878: y = y + 12
        End If
        y = y + 6
    Next
    TextSize 10
    If lensN = 0 Then
        DrawText x0 + 10, y0 + 58, "Type a sentence: the lens shows", &HB8A878
        DrawText x0 + 10, y0 + 72, "how the parser read it.", &HB8A878
    End If
    DrawText x0 + 10, y0 + 141, "WORDS", &H8A7C5C
    DrawText x0 + 52, y0 + 141, "verb", WordInk("1")
    DrawText x0 + 88, y0 + 141, "name", WordInk("2")
    DrawText x0 + 124, y0 + 141, "direction", WordInk("3")
    DrawText x0 + 10, y0 + 154, "REJECTED", &H8A7C5C
    If lRej > 0 Then DrawText x0 + 76, y0 + 154, "" & lRej, &HFF8A70 Else DrawText x0 + 76, y0 + 154, "0", &HD8CCA8
    If lWhy <> "" Then DrawText x0 + 96, y0 + 154, Left(lWhy, 17), &HFF8A70
    DrawText x0 + 10, y0 + 167, "CONFIDENCE", &H8A7C5C
    DrawText x0 + 76, y0 + 167, "(display only)", &H5A5040
    Rect x0 + 10, y0 + 178, 160, 3, &H000000
    Rect x0 + 10, y0 + 178, CInt(160 * Min(1, Max(0, lConf))), 3, &H5AC8E0
    DrawText x0 + 176, y0 + 175, CInt(lConf * 100) & "%", &HB8D8E0
    If busy Then
        For e = 0 To 5
            Circle x0 + 190 + 9 * Cos(ft * 0.3 + e), y0 + 40 + 9 * Sin(ft * 0.3 + e) - 6, 1.6, &H7AE8FF
        Next
    End If
End Sub

' DrawChips puts the scene, the deeds and the model state on the painting.
Public Sub DrawChips(ft As Integer, modelReady As Boolean, progress As Double, asked As Boolean)
    Dim s As String, w As Integer, y As Integer = 8
    If scene = 1 Then s = "THE HALL" Else s = "THE TAVERN"
    Chip 10, y, s & "  DEEDS " & Deeds() & "/4", &HFFE8B0, &H241808, 11
    If lensOnly Then Chip 10, y + 26, "LENS ONLY: NOTHING IS EXECUTED", &H7AE8FF, &H08303C, 11
    If aiOff Then
        s = "AI MODEL NOT AVAILABLE: CLASSIC PARSER"
        w = CInt(Len(s) * 6.6) + 12
        Chip 630 - w, y, s, &HFFC860, &H3A2608, 11
    ElseIf modelReady Then
        s = "  AI READY"
        w = CInt(Len(s) * 6.6) + 12
        Chip 630 - w, y, s, &H8DF0C0, &H0B2A20, 11
        Circle 630 - w + 7, y + 10, 2.5, &H8DF0C0
    ElseIf Not asked Then
        s = "AI ON DEMAND"
        w = CInt(Len(s) * 6.6) + 12
        Chip 630 - w, y, s, &HB8B0A0, &H1E1A14, 11
    ElseIf progress <= 0 Then
        s = "AI WAITING"
        w = CInt(Len(s) * 6.6) + 12
        Chip 630 - w, y, s, &H7AE8FF, &H08303C, 11
    Else
        s = "AI LOADING " & CInt(progress * 100) & "%"
        w = CInt(Len(s) * 6.6) + 12
        Chip 630 - w, y, s, &H7AE8FF, &H08303C, 11
        Rect 630 - w + 3, y + 22, CInt((w - 6) * progress), 2, &H7AE8FF
    End If
End Sub

' DrawHelp covers the screen with a scroll.
Public Sub DrawHelp()
    Dim i As Integer, y As Integer = 84
    SetAlpha 0.78
    Rect 0, 0, 640, 480, &H000000
    SetAlpha 1
    DrawImage parch, 56, 22, 528, 436
    TextSize 18
    DrawText 90, 50, "HOW TO PLAY", &H5A2A14
    TextSize 13
    Dim t() As String = {"Type what you want to do, in English or German.", "  look   take lantern   n s e w u d   i   talk to the innkeeper", "  give the coin to the innkeeper    nimm die Laterne", "Whole sentences work too, and so do two things with and/und:", "  could you pick up the key and walk north?", "", "With an AI model, needle3 reads the free sentences. It picks one", "of three tools per scene (Go, Take, Look in the hall; Talk, Give,", "Go in the tavern) and fills in the words. English is more", "reliable than German. Without a model the classic parser reads", "your sentences from a word table, and the game plays the same.", "", "/lens            show what the parser understood, do nothing", "/reset hall      start again in the hall (or: tavern)", "/help            this page", "", "Goal: bring the wizard his lost ring. Press any key to close."}
    For i = 0 To 16
        If i >= 12 AndAlso i <= 14 Then DrawText 90, y, t(i), &H1C3E5E Else DrawText 90, y, t(i), INK
        y = y + 20
    Next
End Sub
