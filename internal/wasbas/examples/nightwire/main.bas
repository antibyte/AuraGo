' NIGHTWIRE / Interview the three night workers and identify the missing courier.
' The train timetable and verdict are local facts. The model voices one witness at a time.
Screen 1280, 720
SetFPS 40
Const pink = &HFF6B94
Const blue = &H4EE9FF
Const ivory = &HFFF0DD
Dim roles() As String = {"MARA / DISPATCH", "JIN / BARISTA", "NOOR / GUARD"}
Dim clues() As String = {"Only one train left after midnight, the 00:17 eastbound.", "The courier wore a yellow scarf. You sold them coffee at 00:12.", "You saw the yellow scarf board the eastbound train at 00:17."}
Dim style() As String = {"You are a precise station dispatcher", "You are a wry coffee vendor", "You are a tired platform guard"}
Dim routes() As String = {"WEST  23:58", "EAST  00:17", "NORTH 00:28"}
Dim seen(2) As Boolean
Dim t As Double
Dim reply, verdict As String
Dim who As Integer
Dim linking, recording, solve As Boolean

Sub Paragraph(x As Integer, y As Integer, cols As Integer, rows As Integer, size As Integer, ink As Integer, message As String)
    Dim s As String = Trim(Replace(Replace(message, Chr(13), " "), Chr(10), " "))
    Dim i, n As Integer
    TextSize size
    For i = 1 To rows
        If Len(s) = 0 Then Exit For
        n = Min(cols, Len(s))
        If Len(s) > cols Then
            While n > 1 AndAlso Mid(s, n, 1) <> " "
                n -= 1
            Wend
            If n = 1 Then n = cols
        End If
        DrawText x, y, Left(s, n), ink
        s = Trim(Mid(s, n + 1))
        y += size + 8
    Next
End Sub

Sub Interview(i As Integer)
    If LlmBusy() OrElse Not LlmReady() Then Exit Sub
    If solve Then
        If i = 1 Then
            verdict = "Trail confirmed. Eastbound at 00:17. The scarf is on camera."
        Else
            verdict = "Wrong platform. Check the scarf and the departure time."
        End If
        Exit Sub
    End If
    who = i
    reply = ""
    recording = LlmStart("What did you see tonight?", 65, 0.48, style(i) & " in a rainy neon city. Speak one short sentence in first person, plain text only. Include this entire fact and no other evidence: " & clues(i))
End Sub

Sub City()
    Dim i, j, x, y, w, h, col, n As Integer
    Dim f As Double
    Cls &H08091A
    For i = 0 To 85
        Rect 0, i * 5, 1280, 5, RGB(26 + i, 15 + i \ 2, 55 + i)
    Next
    SetBlend 1
    For i = 1 To 32
        SetAlpha 0.036
        Circle 817, 217, 144 + i * 4, &HF33355
    Next
    SetAlpha 1
    SetBlend 0
    For i = -137 To 137
        w = CInt(Sqr(137 * 137 - i * i))
        If i < 0 OrElse (i Mod 12) < 8 Then Line 817 - w, 217 + i, 817 + w, 217 + i, RGB(255, 159 - i \ 2, 102 + i \ 4)
    Next
    For j = 0 To 1
        For i = 0 To 32
            x = i * 41 - 20 + j * 13
            w = 34 + (i * 13 Mod 34)
            f = 0.5 + 0.5 * Sin(i * 42.6 + j * 1.7)
            h = CInt(45 + f * (197 - 55 * j) * Min(1.0, Abs(x - 817) / 270.0))
            If x < 475 Then h = CInt(h * 0.53)
            y = 357 - h
            col = &H302149
            If j = 1 Then col = &H101432
            Rect x, y, w, h, col
            Rect x + 7, y - 10, 12, 12, col
            Line x + 10, y, x + 10, y - 34, col
            If i Mod 4 = 1 Then Circle x + 10, y - 34, 2, pink
            For n = 1 To h \ 12
                If (i * 5 + n * 3) Mod 7 < 3 Then
                    SetAlpha 0.24 + 0.13 * (n Mod 5)
                    Rect x + 4, y + n * 11, 12, 3, blue
                    Rect x + w - 13, y + n * 11, 8, 3, pink
                End If
            Next
            SetAlpha 1
        Next
    Next
    Rect 0, 354, 1280, 110, &H070C21
    For i = 0 To 430
        x = (i * 211) Mod 1280
        y = 360 + (i * 41 Mod 87)
        col = blue
        If i Mod 4 = 0 OrElse Abs(x - 815) < 100 Then col = pink
        SetAlpha 0.08 + 0.22 * Abs(Cos(t * 3 + i * 2.7))
        Line x, y, x + 16 + Sin(i + t) * 14, y, col
    Next
    SetAlpha 1
    For i = 0 To 9
        Rect i * 149 + 16, 317, 12, 53, &H090819
    Next
    Rect 0, 312, 1280, 15, &H060619
    Rect 0, 312, 1280, 2, pink
    For i = 0 To 4
        x = (CInt(t * 190) Mod 2180) - 784 + i * 155
        Rect x, 280, 151, 31, &H1D204D
        Rect x, 305, 151, 2, blue
        For j = 0 To 7
            Rect x + 6 + j * 18, 286, 13, 11, &HFFBC8F
        Next
        If i = 4 Then
            Circle x + 150, 300, 5, ivory
            SetBlend 1
            SetAlpha 0.22
            Circle x + 150, 300, 24, pink
            SetAlpha 1
            SetBlend 0
        End If
    Next
    SetAlpha 0.25
    For i = 1 To 212
        x = (i * 139 + CInt(t * 85)) Mod 1290
        y = (i * 71 + CInt(t * 510)) Mod 447
        Line x, y, x + 3, y + 15, &H88C8FF
    Next
    SetAlpha 1
End Sub

Sub Terminal()
    Dim i, x, col As Integer
    Dim s As String = LlmBackend()
    If linking Then s = "LOADING  " & CInt(LlmProgress() * 100) & "%"
    TextSize 16
    DrawText 50, 37, "K-09   /   MISSING COURIER     00:32", pink
    TextSize 54
    DrawText 46, 68, "NIGHTWIRE", ivory
    TextSize 16
    DrawText 50, 145, "Find the train. Follow the yellow scarf.", ivory
    DrawText 1065, 37, s, blue
    Rect 0, 451, 1280, 269, &H09091B
    Rect 49, 451, 1180, 2, &H472245
    s = reply
    TextSize 17
    If solve Then
        DrawText 50, 473, "CASE FILE   /   CHOOSE A TRAIN", blue
        s = verdict
    Else
        DrawText 50, 473, "ON AIR   /   " & roles(who), pink
        If seen(who) Then DrawText 450, 473, "LOG   " & clues(who), blue
    End If
    If s = "" Then s = "Connecting to the station..."
    If LlmError() <> "" AndAlso Not solve Then s = "Signal lost / " & LlmError() & ". Press R to retry."
    Paragraph 50, 510, 88, 3, 21, ivory, s
    For i = 0 To 2
        x = 50 + 400 * i
        col = &HA7A3C3
        If seen(i) Then col = blue
        If who = i AndAlso Not solve Then col = pink
        If MouseX() >= x AndAlso MouseX() < x + 375 AndAlso MouseY() >= 612 AndAlso MouseY() < 665 Then col = ivory
        Rect x, 612, 375, 53, &H1A1833
        Rect x, 612, 5, 53, col
        TextSize 19
        s = roles(i)
        If solve Then s = routes(i)
        DrawText x + 24, 626, "0" & (i + 1) & "   " & s, col
    Next
    TextSize 15
    DrawText 50, 683, "1 / 2 / 3  SELECT      SPACE  SWITCH BETWEEN RADIO AND VERDICT      ESC  CANCEL OR QUIT", &HAAAACA
End Sub

linking = LlmStartLoad()
Do
    t = Millisecs() / 1000.0
    If linking AndAlso Not LlmBusy() Then
        linking = False
        If LlmReady() Then Interview 0
    End If
    If recording Then
        reply = Replace(LlmText(), "**", "")
        Dim stopAt As Integer = InStr(1, reply, Chr(10) & Chr(10))
        If stopAt > 0 Then reply = Left(reply, stopAt - 1)
        recording = LlmBusy()
        If Not recording AndAlso LlmError() = "" Then seen(who) = True
    End If
    If KeyHit(KEY_ESCAPE) Then
        If LlmBusy() Then LlmCancel Else End
    End If
    If KeyHit(KEY_R) AndAlso Not LlmBusy() Then linking = LlmStartLoad()
    If KeyHit(KEY_SPACE) AndAlso LlmReady() AndAlso Not LlmBusy() Then
        solve = Not solve
        verdict = "Which train did the courier take? Pick a route below."
    End If
    Dim click As Boolean = MouseHit(1)
    Dim i As Integer
    For i = 0 To 2
        If KeyHit(KEY_1 + i) OrElse (click AndAlso MouseX() >= 50 + i * 400 AndAlso MouseX() < 425 + i * 400 AndAlso MouseY() >= 612 AndAlso MouseY() < 665) Then Interview i
    Next
    City
    Terminal
    Flip
Loop
