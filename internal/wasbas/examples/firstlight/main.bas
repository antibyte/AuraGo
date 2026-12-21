' FIRST LIGHT / A conversation with an ocean. Type a question or press 1-3.
' The previous exchange stays in BASIC. Only plain text enters the drawing calls.
Screen 1280, 720
SetFPS 40
Const cyan = &H72F4E7
Const pale = &HE6F5FF
Dim choices() As String = {"What lives below the ice?", "Teach us your greeting.", "Can we land here?"}
Dim heard, asked, draft, history, answer As String
Dim t As Double
Dim connecting, sending As Boolean
Dim count, halo As Integer
Dim wrapped(7) As String
Dim lastMessage As String

Sub Hail(question As String)
    If LlmBusy() OrElse Not LlmReady() Then Exit Sub
    If answer <> "" Then history = " Human said: " & asked & " You replied: " & Left(answer, 350)
    asked = question
    answer = ""
    sending = LlmStart(question, 75, 0.72, "You are a luminous ocean living under alien ice. Speak as we. Answer the visitor in their language. Two short sentences with one vivid sensory detail. No stage directions." & history)
    If sending Then count += 1
End Sub

' Reflow only when the text changes. Keep the newest lines visible even for a long answer.
Sub Paragraph(message As String)
    Dim i, n, row As Integer
    If message <> lastMessage Then
        lastMessage = message
        Dim s As String = Trim(Replace(Replace(message, Chr(13), " "), Chr(10), " "))
        For i = 0 To 7
            wrapped(i) = ""
        Next
        While Len(s) > 0
            n = Min(48, Len(s))
            If Len(s) > 48 Then
                While n > 1 AndAlso Mid(s, n, 1) <> " "
                    n -= 1
                Wend
                If n = 1 Then n = 48
            End If
            If row = 8 Then
                For i = 0 To 6
                    wrapped(i) = wrapped(i + 1)
                Next
                row = 7
            End If
            wrapped(row) = Left(s, n)
            row += 1
            s = Trim(Mid(s, n + 1))
        Wend
    End If
    TextSize 20
    For i = 0 To 7
        If wrapped(i) = "" Then Exit For
        DrawText 650, 281 + i * 26, wrapped(i), pale
    Next
End Sub

' Bake the 49 overlapping additive discs once. Each contributes RGB(1,2,4).
Sub MakeHalo()
    halo = CreateImage(328, 328)
    Dim pixels(327, 327) As Integer
    Dim x, y, k, ink As Integer
    Dim d As Double
    For y = 0 To 163
        For x = 0 To 163
            d = (327 - x * 2) * (327 - x * 2) + (327 - y * 2) * (327 - y * 2)
            k = Min(49, 1 + CInt(Int((327 - Sqr(d)) / 3)))
            If k > 0 Then
                ink = RGB(k, k * 2, k * 4)
                pixels(y, x) = ink
                pixels(y, 327 - x) = ink
                pixels(327 - y, x) = ink
                pixels(327 - y, 327 - x) = ink
            End If
        Next
    Next
    SetImagePixels halo, pixels
End Sub

Sub Sky()
    Dim i, j, x, y, ink As Integer
    Dim a, b, d, h, phase, r As Double
    Cls &H050D20
    For i = 0 To 360
        x = (i * 569 + i * i * 41) Mod 620
        y = (i * 251 + i * i * 17) Mod 720
        SetAlpha 0.48 + 0.4 * Sin(t + i * 5.2)
        Circle x, y, 0.45 + (i Mod 5) * 0.23, &HD3DBFF
    Next
    SetBlend 1
    SetAlpha 1
    DrawImage halo, -9, 32, 656, 656
    SetBlend 0
    SetAlpha 0.38
    Circle 319, 360, 269, &H75A0D8, False
    For i = 0 To 95
        a = i * 6.283185 / 96
        Line 319 + Cos(a) * 269, 360 + Sin(a) * 269, 319 + Cos(a) * 276, 360 + Sin(a) * 276, cyan
    Next
    SetAlpha 1
    ' Horizontal slices of the globe with a moving terminator and a sunlit limb.
    Circle 319, 360, 184, &H69DCE6
    For j = -181 To 181
        h = Sqr(182 * 182 - j * j)
        b = 0.52 + 0.33 * Sin(j * 0.09 + 2 * Sin(j * 0.17 + t * 0.2)) + 0.14 * Cos(j * 0.55)
        d = (182 - j) / 364
        ink = RGB(CInt(22 + 105 * b * d), CInt(76 + 143 * b * d), CInt(131 + 116 * d))
        Line 319 - h, 360 + j, 319 + h, 360 + j, ink
        a = 0.1 + 0.15 * Sin(t * 0.24) - j / 315
        SetAlpha 0.4
        For i = 0 To 5
            Line 319 + h * (a + i * 0.084 - 0.2), 360 + j, 319 + h, 360 + j, &H030822
        Next
        SetAlpha 1
    Next
    For i = 0 To 760
        a = t * 0.05 + i * 0.227
        r = 215 + (i * 71 Mod 75)
        x = CInt(319 + r * Cos(a))
        y = CInt(360 + r * Sin(a) * 0.226 - (x - 319) * 0.32)
        If Sin(a) > 0 OrElse (x - 319) ^ 2 + (y - 360) ^ 2 > 33856 Then
            SetAlpha 0.24 + 0.61 * (i Mod 7) / 7
            Line x, y, x + 5, y - 1, &HBBEBFF
        End If
    Next
    SetAlpha 1
    phase = t * 0.16 - 0.95
    x = 319 + CInt(Cos(phase) * 269)
    y = 360 + CInt(Sin(phase) * 269)
    Circle x, y, 19, &HFFC18F
    Circle x + 5, y + 3, 16, &H452C45
End Sub

Sub ConsoleView()
    Dim i, x, y As Integer
    Dim status As String = LlmBackend()
    If connecting Then status = "LINK  " & CInt(LlmProgress() * 100) & "%"
    TextSize 15
    DrawText 38, 30, "01  /  ECHO ARRAY     +     SECTOR 09", cyan
    DrawText 40, 661, "NEREID   .   12.8 LY   /   1.42 GHz", pale
    DrawText 650, 54, "DEEP SPACE   /   TRANSMISSION  0" & count, cyan
    DrawText 1110, 54, status, &HFFC18F
    TextSize 52
    DrawText 646, 93, "FIRST LIGHT", pale
    TextSize 17
    DrawText 650, 177, "YOU   " & Left(asked, 45), &HA2BBE3
    For i = 0 To 113
        x = 651 + i * 5
        y = CInt(4 + 3 * Cos(t * 3 + i * 0.2))
        If sending Then y += CInt(20 * Abs(Sin(i * 0.24 - t * 8) * Cos(i * 0.1 + t * 5)))
        Rect x, 239 - y, 2, 2 * y, cyan
    Next
    heard = answer
    If connecting Then heard = "Listening for the ocean beneath the ice..."
    If sending AndAlso heard = "" Then heard = "Decoding..."
    If Not LlmBusy() AndAlso LlmError() <> "" Then heard = "Link lost / " & LlmError() & ". Press Enter to reconnect."
    Paragraph heard
    For i = 0 To 2
        y = 498 + 33 * i
        If MouseX() >= 640 AndAlso MouseY() >= y AndAlso MouseY() < y + 33 Then Rect 643, y, 580, 30, &H112F45
        TextSize 17
        DrawText 652, y + 5, "[" & (i + 1) & "]  " & choices(i), cyan
    Next
    Rect 645, 612, 582, 50, &H0D253F
    TextSize 19
    DrawText 655, 624, "> " & Right(draft, 43) & "_", pale
    TextSize 14
    DrawText 650, 674, "TYPE + ENTER  /  SEND     ESC  /  CANCEL OR QUIT", &HA2BBE3
End Sub

connecting = LlmStartLoad()
MakeHalo
Do
    t = Millisecs() / 1000.0
    If connecting AndAlso Not LlmBusy() Then
        connecting = False
        If LlmReady() Then Hail "Earth calling. Who is there?"
    End If
    If sending Then
        answer = LlmText()
        sending = LlmBusy()
    End If
    If MouseHit(1) AndAlso MouseX() >= 640 AndAlso MouseY() >= 498 AndAlso MouseY() < 597 Then Hail choices((MouseY() - 498) \ 33)
    Dim ch As String = InKey
    If ch <> "" Then
        Dim k As Integer = Asc(ch)
        If k = 27 Then
            If LlmBusy() Then LlmCancel Else End
        ElseIf k = 13 Then
            If Not LlmReady() Then
                connecting = LlmStartLoad()
            ElseIf Len(Trim(draft)) > 0 AndAlso Not LlmBusy() Then
                Hail draft
                draft = ""
            End If
        ElseIf k = 8 Then
            If Len(draft) > 0 Then draft = Left(draft, Len(draft) - 1)
        ElseIf k >= 49 AndAlso k <= 51 AndAlso draft = "" Then
            Hail choices(k - 49)
        ElseIf k >= 32 AndAlso Len(draft) < 160 Then
            draft &= ch
        End If
    End If
    Sky
    ConsoleView
    Flip
Loop
