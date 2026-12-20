' WILDTYPE / Type a habitat to discover a new plant.
' The reply selects a palette and a drawing seed. No generated instructions run.
Screen 1280, 720
SetFPS 40
Const pine = &H103F36
Const paper = &HF6F0D8
Const sage = &H567460
Dim habitats() As String = {"A salt marsh at sunrise", "A glacier lit by stars", "A warm volcanic island"}
Dim habitat, draft, notes, flower, previous As String
Dim loading, growing As Boolean
Dim seed As Integer = 237, plate As Integer = 0, hue As Integer = &HE85730
Dim t, born As Double

Sub Discover(whereAt As String)
    If LlmBusy() OrElse Not LlmReady() Then Exit Sub
    habitat = whereAt
    previous = flower
    flower = ""
    notes = ""
    growing = LlmStart(whereAt, 110, 0.62, "Invent a flower for this habitat. Return one JSON object with three string fields: color (GOLD, CORAL or BLUE), name (two words), note (explain an unusual adaptation in 24 words).", True)
End Sub

Sub Identify()
    Dim raw As String = Trim(LlmText())
    Dim i As Integer
    If raw = "" OrElse LlmError() <> "" Then
        flower = previous
        Exit Sub
    End If
    seed = 0
    For i = 1 To Min(120, Len(raw))
        seed = (seed * 31 + Asc(Mid(raw, i, 1))) Mod 997
    Next
    If JsonValid(raw) = 0 OrElse JsonHas(raw, "/name") = 0 OrElse JsonHas(raw, "/note") = 0 OrElse JsonHas(raw, "/color") = 0 Then
        flower = "Uncatalogued"
        notes = "Incomplete field note. Try another habitat."
        Exit Sub
    End If
    flower = Trim(JsonGet(raw, "/name"))
    notes = Trim(JsonGet(raw, "/note"))
    hue = &HC03E27
    Dim pigment As String = UCase(Trim(JsonGet(raw, "/color")))
    If pigment = "GOLD" Then hue = &HBE7912
    If pigment = "BLUE" Then hue = &H3A66B4
    born = t
    plate += 1
End Sub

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

' A leaf is a ribbon of cross-sections around a curved central vein.
Sub Leaf(x As Double, y As Double, a As Double, length As Double, w As Double, ink As Integer)
    Dim i As Integer
    Dim u, v, cx, cy, dx, dy As Double
    dx = Cos(a)
    dy = Sin(a)
    LineWidth 3
    For i = 0 To 62
        u = i / 62.0
        v = Sin(u * 3.14159)
        cx = x + dx * length * u - dy * 11 * v
        cy = y + dy * length * u + dx * 11 * v
        Line cx, cy, cx - dy * w * v, cy + dx * w * v, ink
        Line cx, cy, cx + dy * w * v, cy - dx * w * v, &H79A47D
        If i Mod 6 = 1 Then Line cx, cy, cx + dy * w * v + dx * 9, cy - dx * w * v + dy * 9, &HBDD1A6
    Next
    LineWidth 1
End Sub

Sub Bloom(x As Double, y As Double, r As Double, phase As Double)
    Dim i, j, petals As Integer
    Dim a, u, v, d As Double
    petals = 7 + seed Mod 8
    For i = 0 To petals - 1
        a = phase + i * 6.283185 / petals
        For j = 14 To 1 Step -1
            u = j / 14.0
            v = r * (0.15 + u * 0.79)
            d = r * (0.11 + 0.115 * Sin(u * 2.96))
            Circle x + v * Cos(a), y + v * Sin(a), d, hue
            If j Mod 3 = 0 Then
                SetAlpha 0.16
                Circle x + v * Cos(a), y + v * Sin(a), d * 0.9, paper
                SetAlpha 1
            End If
        Next
        Line x, y, x + v * 3 * Cos(a), y + v * 3 * Sin(a), &HFFD983
    Next
    Circle x, y, r * 0.33, pine
    For i = 1 To 47
        a = i * 2.4 + phase
        v = Sqr(i / 48.0) * r * 0.29
        ' Snap the pollen to a sixteenth-pixel grid across native and browser trigonometry.
        Circle CInt((x + v * Cos(a)) * 16) / 16, CInt((y + v * Sin(a)) * 16) / 16, r * 0.027, &HFFD66B
    Next
End Sub

Sub Illustration()
    Dim i, side As Integer
    Dim x, y, a, r, bend, scale As Double
    Cls paper
    Rect 22, 22, 602, 676, &HE1E7C8
    Circle 323, 350, 258, &HEBEBD0
    Circle 323, 350, 259, sage, False
    For i = 0 To 119
        a = i * 6.283185 / 120
        Line 323 + 264 * Cos(a), 350 + 264 * Sin(a), 323 + 269 * Cos(a), 350 + 269 * Sin(a), sage
    Next
    bend = 12 * Sin(t * 0.95) + seed Mod 40 - 20
    scale = Min(1.0, 0.12 + (t - born) * 1.4)
    LineWidth 7
    Line 321, 630, 321 + bend, 244, pine
    LineWidth 1
    For i = 0 To 7
        side = 1 - 2 * (i Mod 2)
        x = 321 + bend * (i + 1) / 10
        y = 597 - i * 35
        a = -1.57 + side * (0.83 + 0.33 * Cos(i * 2.5 + t * 0.43))
        Leaf x, y, a, 139 + (seed * (i + 1) Mod 48), 19 + seed Mod 19, pine
    Next
    For i = 0 To 2
        x = 321 + bend + (i - 1) * 158
        y = 207 + Abs(i - 1) * 99 + 16 * Sin(i + seed)
        LineWidth 4
        Line 321 + bend * 0.5, 394, x, y, pine
        LineWidth 1
        r = (100 - 41 * Abs(i - 1)) * scale
        Bloom x, y, r, 0.11 * Sin(t + i) + seed
    Next
    TextSize 15
    DrawText 50, 46, "FLORA / STUDY " & plate, pine
    DrawText 455, 646, "SEED  " & seed, sage
End Sub

Sub Journal()
    Dim i, y As Integer
    Dim label As String = LlmBackend()
    If loading Then label = CInt(LlmProgress() * 100) & "%"
    TextSize 16
    DrawText 684, 53, "FIELD JOURNAL   /   GENERATIVE BOTANY", pine
    DrawText 1120, 53, label, sage
    TextSize 55
    DrawText 680, 91, "WILDTYPE", pine
    Rect 685, 172, 530, 2, pine
    TextSize 18
    DrawText 685, 198, Left(habitat, 47), sage
    TextSize 29
    DrawText 685, 245, Left(flower, 29), hue
    label = notes
    If loading Then label = "Opening the field journal..."
    If growing Then label = "Decoding specimen   /   " & Len(LlmText()) & " characters"
    If LlmError() <> "" Then label = "Model unavailable / " & LlmError() & ". Press Enter to retry."
    Paragraph 685, 299, 45, 6, 19, pine, label
    For i = 0 To 2
        y = 478 + 37 * i
        If MouseX() >= 680 AndAlso MouseY() >= y AndAlso MouseY() < y + 37 Then Rect 680, y, 535, 35, &HE1E7C8
        TextSize 18
        DrawText 686, y + 6, "0" & (i + 1) & "  " & habitats(i), pine
    Next
    Rect 680, 604, 541, 48, pine
    TextSize 18
    DrawText 695, 617, "> " & Right(draft, 43) & "_", paper
    TextSize 14
    DrawText 685, 668, "DESCRIBE A HABITAT + ENTER    /    ESC TO CANCEL OR QUIT", sage
End Sub

loading = LlmStartLoad()
born = -1
Do
    t = Millisecs() / 1000.0
    If loading AndAlso Not LlmBusy() Then
        loading = False
        If LlmReady() Then Discover habitats(0)
    End If
    If growing AndAlso Not LlmBusy() Then
        growing = False
        Identify
    End If
    Dim ch As String = InKey
    If ch <> "" Then
        Dim k As Integer = Asc(ch)
        If k = 27 Then
            If LlmBusy() Then LlmCancel Else End
        ElseIf k = 13 AndAlso Not LlmBusy() Then
            If Not LlmReady() Then
                loading = LlmStartLoad()
            ElseIf Trim(draft) <> "" Then
                Discover draft
                draft = ""
            End If
        ElseIf k = 8 Then
            If Len(draft) > 0 Then draft = Left(draft, Len(draft) - 1)
        ElseIf k >= 49 AndAlso k <= 51 AndAlso draft = "" Then
            Discover habitats(k - 49)
        ElseIf k >= 32 AndAlso Len(draft) < 120 Then
            draft &= ch
        End If
    End If
    If MouseHit(1) AndAlso MouseX() >= 680 AndAlso MouseY() >= 478 AndAlso MouseY() < 589 Then Discover habitats((MouseY() - 478) \ 37)
    Illustration
    Journal
    Flip
Loop
