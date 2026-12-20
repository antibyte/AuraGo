' PULSE 128 / the instruments. The readouts sample real time, never target FPS.
Import engine
Import quality

Dim names() As String = {"CORONA", "UNDERTOW", "KNOT", "RED SHIFT"}
Dim white As Integer = &HEEF4FF
Dim soft As Integer = &H95A6C3
Dim ice As Integer = &H6FF1E2
Dim sun As Integer = &HFFA363
Dim history(95) As Double
Dim head As Integer

Public Sub Instruments(scene As Integer, age As Double, simd As Boolean, mic As Double, muted As Boolean, bass As Double, body As Double, air As Double)
    Dim i, x, y, ink As Integer
    Dim a, v As Double
    Dim label As String
    For i = 0 To 11
        SetAlpha 0.072 * (12 - i)
        Rect 0, i * 10, 1280, 10, &H030715
        Rect 0, 710 - i * 10, 1280, 10, &H030715
    Next
    SetAlpha 1
    ' The mark is a four-lane impulse.
    LineWidth 4
    For i = 0 To 3
        x = 43 + i * 8
        y = 41 + CInt(8 * Sin(i * 1.5 + age * 3))
        Line x, y + 15, x + 7, y - 10, ice
    Next
    LineWidth 1
    TextSize 29
    DrawText 88, 30, "PULSE", white
    TextSize 18
    DrawText 184, 37, "128", ice
    TextSize 13
    DrawText 43, 74, "WASBAS    /    LIVE FIELD", soft
    label = "SCALAR"
    ink = sun
    If simd Then
        label = "SIMD x4"
        ink = ice
    End If
    TextSize 16
    DrawText 917, 35, "WASM", soft
    DrawText 973, 35, label, ink
    If fps > 0 Then
        DrawText 1138, 35, fps & " FPS", white
        TextSize 14
        DrawText 917, 64, tenths \ 10 & "." & tenths Mod 10 & " ms", white
        DrawText 1000, 64, "SOLVE", soft
        DrawText 1090, 64, rate & " M steps/s", white
    Else
        DrawText 1138, 35, "LIVE", white
    End If
    TextSize 13
    label = "FIXED"
    If automatic Then label = "AUTO"
    DrawText 917, 88, "8,192 x " & banks * 128 & "  /  " & label & " " & banks & "x  " & strands & " STRANDS", soft
    ' Scrolling strip of sound levels. A voice adds a warm marker.
    history(head) = bass * 6 + body * 5 + air * 10 + Max(0.0, mic) * 32
    head = (head + 1) Mod 96
    For i = 0 To 95
        a = history((head + i) Mod 96)
        v = Min(27.0, a)
        SetAlpha 0.36 + i / 160.0
        Rect 448 + i * 4, 637 - v, 2, 1 + v, ice
    Next
    SetAlpha 1
    TextSize 13
    label = "MUSIC"
    If muted Then label = "MUTED"
    If mic >= 0 Then
        label = label & " + MIC"
        Circle 622, 602, 3 + Min(8.0, mic * 45), sun
    End If
    DrawText 853, 624, label, ice
    TextSize 17
    DrawText 43, 620, "0" & (scene + 1), ice
    DrawText 89, 620, names(scene), white
    TextSize 13
    DrawText 43, 668, "1-4  SCENE     DRAG  ORBIT     SPACE  IMPULSE", soft
    DrawText 868, 668, "M  MUSIC    T  LOAD    H  HUD    ESC  EXIT", soft
    Rect 43, 651, 1194, 1, &H283851
    For i = 0 To 3
        x = 43 + i * 299
        If i < scene Then Rect x, 651, 296, 1, ice
        If i = scene Then Rect x, 650, 1 + 295 * Min(1.0, age / 11.57143), 2, ice
        Rect x, 648, 1, 7, soft
    Next
End Sub
