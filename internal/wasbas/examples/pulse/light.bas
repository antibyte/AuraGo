' PULSE 128 / additive sprite atlas and the luminous trails behind the stage.
' Tiny point spread functions share a texture. Keep all sprites in one batch.
Public Dim glow, haze As Integer
Public Dim hue(7) As Integer
Dim rr() As Integer = {255, 255, 254, 184, 67, 25, 82, 235}
Dim gg() As Integer = {78, 157, 223, 106, 100, 204, 255, 251}
Dim bb() As Integer = {42, 51, 135, 255, 255, 251, 222, 255}

Public Sub MakeLight()
    Dim x, y, f As Integer
    Dim u, v, d, intensity As Double
    glow = CreateImage(160, 20)
    haze = CreateImage(768, 96)
    For f = 0 To 7
        hue(f) = RGB(rr(f), gg(f), bb(f))
        For y = 0 To 19
            For x = 0 To 19
                u = x - 9.5
                v = y - 9.5
                d = u * u + v * v
                intensity = Min(1.0, 1.3 * Exp(-d * 0.64) + 0.24 * Exp(-d * 0.119) + 0.085 * Exp(-d * 0.042))
                SetPixel glow, x + f * 20, y, RGB(CInt(rr(f) * intensity), CInt(gg(f) * intensity), CInt(bb(f) * intensity))
            Next
        Next
        For y = 0 To 95
            For x = 0 To 95
                u = (x - 47.5) / 47.5
                v = (y - 47.5) / 47.5
                d = u * u + v * v
                intensity = Max(0.0, 0.58 * Exp(-d * 5) + 0.42 * Exp(-d * 25) - 0.004)
                SetPixel haze, x + f * 96, y, RGB(CInt(rr(f) * intensity), CInt(gg(f) * intensity), CInt(bb(f) * intensity))
            Next
        Next
    Next
    SetFrames glow, 20, 20
    SetFrames haze, 96, 96
End Sub

Public Sub Sky(t As Double, warm As Integer, cool As Integer, flash As Double)
    Dim i, x, y As Integer
    Dim z, px, py As Double
    SetBlend 0
    SetAlpha 1
    Cls RGB(3, 5, 14)
    SetBlend 1
    SetAlpha 0.18
    DrawSprite haze, 495 + 90 * Cos(t * 0.6), 320, 0, 13, cool
    SetAlpha 0.14
    DrawSprite haze, 854, 432 + 73 * Sin(t * 0.6), 0, 10, warm
    SetAlpha 0.21
    DrawSprite haze, 629, 338, 0, 9.6, 4
    ' Low-discrepancy dust in perspective. Recycle the stars behind the eye.
    For i = 1 To 850
        x = (i * 331) Mod 1357 - 679
        y = (i * i * 19) Mod 863 - 431
        z = i * 0.61803398875 - t * 0.046
        z = z - Int(z) + 0.09
        px = 640 + x / z
        py = 359 + y / z
        If px > 0 AndAlso px < 1280 AndAlso py > 0 AndAlso py < 720 Then
            SetAlpha 0.09 + 0.35 * (1.1 - z) + flash * 0.17
            DrawSprite glow, px, py, 0, 0.23 + 0.21 / z, 7
        End If
    Next
    SetAlpha 1
End Sub

Public Sub Flare(x As Double, y As Double, size As Double, tint As Integer)
    SetAlpha 0.24
    DrawSprite haze, x, y, 0, 2.4 * size, tint
    SetAlpha 0.6
    DrawSprite glow, x, y, 0, 4.1 * size, tint
    SetAlpha 1
    DrawSprite glow, x, y, 0, 1.35 * size, 7
    LineWidth 0.85
    Dim i As Integer
    For i = 1 To 6
        Dim w As Double = i * 8.0 * size
        SetAlpha 0.52 / i
        Line x - w, y, x + w, y, hue(tint)
        Line x, y - w * 0.38, x, y + w * 0.38, hue(tint)
    Next
    SetAlpha 1
End Sub
