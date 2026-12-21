' ui.bas - the lower strip of the 2D layer, an opaque apron under the stage with fixed slots in one row: the language wheel
' (five chips on an arc) at the left, the subtitles in the middle (spoken words bright, the rest dim) and the voice
' picker at the right, with the hint and the licence credit on a line of their own below. The level meter is an arc of
' dots above the strip. The show sets the public alphas and flags; the cards are in cards.bas.
Import util
Import tale
Import voice
Import cards

Public Dim uiA, hintA, subA, finish As Double
Public Dim uiLine, uiLang As Integer
Public Dim parrotTurn, idleHint As Boolean
Public Dim parrotText As String
Const STRIPY = 628
Dim gold As Integer = RGB(244, 192, 92)
Dim goldHi2 As Integer = RGB(255, 232, 170)
Dim cream As Integer = RGB(255, 244, 218)
Dim dim1 As Integer = RGB(168, 162, 176)
Dim lab As Integer = RGB(196, 186, 168)
Dim ink As Integer = RGB(10, 8, 14)
Dim panel As Integer = RGB(24, 18, 28)
Dim c0 As Integer = RGB(150, 118, 70)
Dim c1 As Integer = RGB(40, 24, 8)
Dim c2 As Integer = RGB(206, 190, 160)
Dim c3 As Integer = RGB(150, 120, 70)
Dim c4 As Integer = RGB(255, 200, 90)
Dim c5 As Integer = RGB(255, 226, 150)
Dim c6 As Integer = RGB(120, 230, 110)
Dim c7 As Integer = RGB(255, 170, 120)
Dim chX(4), chY(4), mdX(10), mdY(10) As Double

' InitUi precomputes the chip centres of the language arc and the dots of the level meter.
Public Sub InitUi()
    Dim i As Integer
    For i = 0 To 4
        chX(i) = 46 + 56 * i
        chY(i) = 682 - 8 * Sin(i * PI / 4)
    Next
    For i = 0 To 10
        mdX(i) = 640 + 92 * Cos((172 - i * 16.4) * PI / 180)
        mdY(i) = 614 - 15 * Sin((172 - i * 16.4) * PI / 180)
    Next
End Sub

' PillX and PillY give the corner of voice pill j (two columns, two rows, in the right slot).
Function PillX(j As Integer) As Integer
    Return 986 + (j Mod 2) * 142
End Function

Function PillY(j As Integer) As Integer
    Return 654 + (j \ 2) * 26
End Function

' UiHit tells what a click at (mx, my) hits: 1 to 5 a language chip, 11 and up a voice pill, 0 nothing.
Public Function UiHit(mx As Integer, my As Integer) As Integer
    Dim i As Integer
    If uiA < 0.5 Then Return 0
    For i = 0 To 4
        If Abs(mx - chX(i)) < 22 AndAlso Abs(my - chY(i)) < 22 Then Return 1 + i
    Next
    If mode = 1 Then
        For i = 0 To Min(nVoice, 4) - 1
            If mx > PillX(i) AndAlso mx < PillX(i) + 136 AndAlso my > PillY(i) AndAlso my < PillY(i) + 24 Then Return 11 + i
        Next
    End If
    Return 0
End Function

' DrawStrip draws the opaque apron: it hides the stage edge, so nothing of the 3D view reaches the interface.
Sub DrawStrip()
    SetAlpha 1
    Rect 0, STRIPY, 1280, 720 - STRIPY, ink
    SetAlpha 0.18
    Rect 0, STRIPY - 12, 1280, 12, ink
    SetAlpha 0.3
    Rect 0, STRIPY - 5, 1280, 5, ink
    SetAlpha 0.95
    Rect 0, STRIPY, 1280, 2, gold
    SetAlpha 0.35
    Rect 0, STRIPY + 2, 1280, 1, goldHi2
    SetAlpha 1
End Sub

' DrawWheel draws the five language chips; the active one is lit gold with a halo.
Sub DrawWheel(a As Double)
    Dim i As Integer
    SetAlpha a
    Centered 150, STRIPY + 8, "LANGUAGE  -  KEYS 1 TO 5", 11, lab
    For i = 0 To 4
        If i <> uiLang Then
            SetAlpha a * 0.9
            Circle chX(i), chY(i), 17, c0, False
        End If
    Next
    Halo chX(uiLang), chY(uiLang), 22, gold, a
    SetAlpha a
    Circle chX(uiLang), chY(uiLang), 17, gold
    Circle chX(uiLang), chY(uiLang), 17, cream, False
    For i = 0 To 4
        If i = uiLang Then
            Centered chX(i), chY(i) - 7, LangChip(i), 14, c1
        Else
            Centered chX(i), chY(i) - 7, LangChip(i), 14, c2
        End If
    Next
End Sub

' DrawVoices draws the voice pills in the right slot (up to four around the chosen one), or the silent note.
Sub DrawVoices(a As Double)
    Dim j, first As Integer
    SetAlpha a
    TextSize 11
    DrawText 986, STRIPY + 8, "VOICE  -  KEY V", lab
    If mode <> 1 OrElse nVoice = 0 Then
        SetAlpha a * 0.8
        Rect 986, PillY(0), 278, 24, panel
        SetAlpha a
        TextSize 13
        DrawText 998, PillY(0) + 6, "silent rehearsal (no voice)", dim1
        SetAlpha 1
        Exit Sub
    End If
    first = Max(0, Min(curVoice - 1, nVoice - 4))
    For j = 0 To Min(nVoice, 4) - 1
        SetAlpha a
        Rect PillX(j), PillY(j), 136, 24, panel
        If first + j = curVoice Then
            Rect PillX(j), PillY(j), 4, 24, gold
            TextSize 14
            DrawText PillX(j) + 12, PillY(j) + 5, VoiceLabel(first + j), cream
        Else
            TextSize 14
            DrawText PillX(j) + 12, PillY(j) + 5, VoiceLabel(first + j), dim1
        End If
        TextSize 11
        DrawText PillX(j) + 108, PillY(j) + 7, VoiceTag(first + j), gold
    Next
    SetAlpha 1
End Sub

' DrawMeter draws the level meter: an arc of 11 dots above the strip that light up to the speech level.
Sub DrawMeter(a As Double, lv As Double)
    Dim i, n As Integer
    n = CInt(Int(lv * 11 + 0.999))
    SetAlpha a * 0.5
    For i = n + (n Mod 2) To 10 Step 2
        Circle mdX(i), mdY(i), 2, c3
    Next
    If n < 1 Then Exit Sub
    SetBlend 1
    SetAlpha a * 0.3
    For i = 0 To Min(10, n - 1)
        Circle mdX(i), mdY(i), 7, c4
    Next
    SetBlend 0
    SetAlpha a
    For i = 0 To Min(10, n - 1)
        Circle mdX(i), mdY(i), 3, c5
    Next
End Sub

' DrawSubtitles draws the current line on a panel in the middle slot, the spoken words bright and the rest dim; a
' parrot word shows large in green. Lines longer than 52 letters break at the space nearest the middle.
Sub DrawSubtitles(a As Double)
    Dim s, r1, r2 As String
    Dim brk, n, i As Integer
    Dim w As Double
    If a <= 0 Then Exit Sub
    SetAlpha a
    Rect 316, STRIPY + 8, 648, 62, panel
    If parrotTurn Then
        Centered 640, STRIPY + 24, parrotText, 34, c6
        TextSize 11
        DrawText 328, STRIPY + 14, "PEPPER", c6
        SetAlpha 1
        Exit Sub
    End If
    If uiLine < 1 Then
        If idleHint Then
            SetAlpha a * Min(1.0, finish)
            Centered 640, STRIPY + 30, "The tale is told.   Space tells it again.", 20, cream
        End If
        SetAlpha 1
        Exit Sub
    End If
    s = LineText(uiLang, uiLine)
    n = 0
    If shown > 0 Then n = wLen(shown - 1)
    brk = 0
    If Len(s) > 52 Then
        For i = Len(s) \ 2 To 1 Step -1
            If Mid(s, i, 1) = " " Then
                brk = i
                Exit For
            End If
        Next
    End If
    TextSize 21
    If brk = 0 Then
        w = Len(s) * 11.76 / 2
        SetAlpha a * subA
        DrawText 640 - w, STRIPY + 30, s, dim1
        SetAlpha a
        DrawText 640 - w, STRIPY + 30, Left(s, n), cream
    Else
        r1 = Left(s, brk - 1)
        r2 = Mid(s, brk + 1)
        SetAlpha a * subA
        DrawText 640 - Len(r1) * 11.76 / 2, STRIPY + 16, r1, dim1
        DrawText 640 - Len(r2) * 11.76 / 2, STRIPY + 43, r2, dim1
        SetAlpha a
        DrawText 640 - Len(r1) * 11.76 / 2, STRIPY + 16, Left(r1, n), cream
        If n > brk Then DrawText 640 - Len(r2) * 11.76 / 2, STRIPY + 43, Left(r2, n - brk), cream
    End If
    SetAlpha 1
End Sub

' DrawBottom draws the hint (it fades) at the left and the licence credit at the right on the last line, always whole.
Sub DrawBottom(a As Double)
    Dim h As String = "1-5 language    V voice    Space again    drag to look around"
    TextSize 12
    If hintA > 0 Then
        SetAlpha a * hintA
        DrawText 16, 703, h, cream
    End If
    SetAlpha 1
End Sub

' DrawCredit is the licence notice: always drawn, fully opaque, on the apron.
Sub DrawCredit()
    Dim c As String = "Speech: Phonon by Gradium, CC BY-NC 4.0, runs on this device"
    SetAlpha 1
    TextSize 12
    DrawText 1264 - Len(c) * 12 * 0.56, 703, c, lab
End Sub

' DrawUI draws the whole 2D layer for this frame.
Public Sub DrawUI(lv As Double)
    DrawStrip
    DrawCredit
    If uiA > 0.01 Then
        DrawWheel uiA
        DrawVoices uiA
        DrawMeter uiA, lv
        DrawSubtitles uiA
        DrawBottom uiA
    End If
    DrawTitle titleA
    If mode = 2 Then DrawBanner Max(uiA, titleA)
    DrawCard cardA
    If notice <> "" Then
        TextSize 13
        SetAlpha 0.9
        DrawText 24, 24, notice, c7
        SetAlpha 1
    End If
End Sub
