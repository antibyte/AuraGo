' Lightworks | An interactive sampler for the entire 2D effects library.
' Every highlight, spark and miniature is drawn by the program. Try changing
' the Effect2D call in Stage, or copy that one line into your own frame loop.

Const INK = &H070B18
Const MINT = &H58F3D0
Const DIMMED = &H92A3C3
Const WHITE = &HEBF6FF
Dim selection As Integer = 5
Dim palette, page, mx, my, hover, i As Integer
Dim paused, hit As Boolean
Dim name As String
Dim elapsed As Double = 0.26
Dim scale As Double = 1
Dim density As Double = 1
Dim swatches() As Integer = {-1, &HFF622F, &HFFCA42, &H47FAC0, &H3CC8FF, &HA985FF, &HFF5B9B}
Dim starsX(159), starsY(159) As Double

Function Two(n As Integer) As String
    Return Right("0" & Str(n), 2)
End Function

Sub SelectFx(id As Integer)
    selection = (id + 29) Mod 30 + 1
    elapsed = 0.13
End Sub

Sub Stage()
    ' The origin is at the centre of the composition. Lower the size to fit a HUD.
    Dim age As Double = elapsed - 1.5 * Int(elapsed / 1.5)
    If selection <> 4 And selection <> 7 And selection <> 9 And selection <> 16 And selection <> 18 Then age = elapsed
    Effect2D name, 540, 258, 151 * scale, age, swatches(palette), density
End Sub

Sub Stars()
    Cls INK
    For j As Integer = 0 To 159
        Dim k As Double = starsX(j) + elapsed * (1 + j Mod 8)
        k = k - 1080 * Int(k / 1080)
        Dim col As Integer = &H233652
        If j Mod 7 = 0 Then col = &H50688A
        Circle k, starsY(j), 0.7 + (j Mod 4) * 0.14, col
    Next
    Circle 540, 258, 192, &H162339, False
    Circle 540, 258, 197, &H101B30, False
    For j As Integer = 0 To 3
        Dim x As Integer = 326 + 428 * (j Mod 2)
        Dim y As Integer = 76 + 364 * (j \ 2)
        Line x, y, x + 19 * (1 - 2 * (j Mod 2)), y, &H405370
        Line x, y, x, y + 19 * (1 - 2 * (j \ 2)), &H405370
    Next
End Sub

Sub Rail()
    TextSize 13
    For j As Integer = 0 To 5
        Dim id As Integer = page * 6 + j + 1
        Dim x As Integer = 30 + 171 * j
        Dim edge As Integer = &H253453
        Dim shade As Integer = &H0C1426
        If id = hover Then edge = &H6382A6
        If id = selection Then
            edge = MINT
            shade = &H10252E
        End If
        Rect x, 485, 164, 109, shade
        Rect x, 485, 164, 109, edge, False
        If id = selection Then Rect x, 485, 164, 3, edge
        DrawText x + 10, 494, Two(id), DIMMED
        Dim key As String = EffectName2D(id)
        Dim age As Double = elapsed
        If id = 4 Or id = 7 Or id = 9 Or id = 16 Or id = 18 Then age = 0.06 + 0.61 * (elapsed - Int(elapsed))
        Effect2D key, x + 82, 530, 29, age, -1, 0.46
        DrawText x + 82 - Len(key) * 4, 570, UCase(key), WHITE
    Next
    For j As Integer = 0 To 4
        Dim col As Integer = &H293952
        If page = j Then col = MINT
        Rect 456 + j * 35, 616, 28, 4, col
    Next
    DrawText 32, 611, "<   PREV", DIMMED
    DrawText 982, 611, "NEXT   >", DIMMED
End Sub

Sub Labels()
    TextSize 15
    DrawText 32, 26, "LIGHTWORKS    /    2D", MINT
    DrawText 927, 26, Two(selection) & "  /  30", WHITE
    TextSize 32
    DrawText 30, 94, UCase(name), WHITE
    TextSize 14
    DrawText 32, 142, "Effect2D  " & Chr(34) & name & Chr(34) & ",", DIMMED
    DrawText 32, 168, "540, 258, " & Str(CInt(scale * 151)), DIMMED
    DrawText 32, 372, "C    TINT", WHITE
    For j As Integer = 0 To 6
        Dim c As Integer = swatches(j)
        If j = 0 Then c = WHITE
        Circle 41 + j * 28, 411, 7, c
        If palette = j Then Circle 41 + j * 28, 411, 11, WHITE, False
    Next
    DrawText 870, 324, "UP/DOWN    SIZE", WHITE
    DrawText 870, 351, "D          DENSITY", DIMMED
    DrawText 870, 378, "R          REPLAY", DIMMED
    If paused Then
        DrawText 870, 405, "SPACE      PLAY", MINT
    Else
        DrawText 870, 405, "SPACE      PAUSE", DIMMED
    End If
End Sub

Screen 1080, 648
For i = 0 To 159
    starsX(i) = (i * 199 + i * i * 57) Mod 1080
    starsY(i) = 8 + (i * 83 + i * i * 13) Mod 458
Next
Do
    If KeyHit(KEY_ESCAPE) Then Exit Do
    hit = MouseHit(1)
    mx = MouseX()
    my = MouseY()
    If KeyHit(KEY_LEFT) Then SelectFx selection - 1
    If KeyHit(KEY_RIGHT) Then SelectFx selection + 1
    If KeyHit(KEY_SPACE) Then paused = Not paused
    If KeyHit(KEY_C) Then palette = (palette + 1) Mod 7
    If KeyHit(KEY_R) Then elapsed = 0
    If KeyHit(KEY_D) Then
        density = density + 0.5
        If density > 2.5 Then density = 0.5
    End If
    If KeyHit(KEY_UP) Then scale = Min(1.35, scale + 0.1)
    If KeyHit(KEY_DOWN) Then scale = Max(0.35, scale - 0.1)
    page = (selection - 1) \ 6
    hover = 0
    If my >= 485 And my < 595 And mx >= 30 And mx < 1056 Then
        hover = page * 6 + (mx - 30) \ 171 + 1
        If hit Then SelectFx hover
    End If
    If hit And my > 598 Then
        If mx < 440 Then
            SelectFx selection - 6
        ElseIf mx > 640 Then
            SelectFx selection + 6
        Else
            SelectFx Min(4, Max(0, (mx - 456) \ 35)) * 6 + 1
        End If
    End If
    If hit And mx < 230 And my > 385 And my < 440 Then palette = Max(0, Min(6, (mx - 27) \ 28))
    If hit And mx > 320 And mx < 760 And my < 455 Then elapsed = 0
    page = (selection - 1) \ 6
    name = EffectName2D(selection)
    If Not paused Then elapsed = elapsed + Min(0.05, DeltaTime())
    Stars
    Stage
    Labels
    Rail
    Flip
Loop
