' fx.bas - the glow behind the lens and the scan: a faint grid and a sweeping beam over the picture.
Import Store
Import Ui

Public Sub BackGlow()
    Dim k As Integer
    SetBlend 1
    For k = 0 To 6
        SetAlpha 0.02
        Circle LX + LW / 2, LY + LH / 2, 90 + k * 62, &H1C3C9A
    Next
    SetBlend 0
    SetAlpha 1
End Sub

' Scan draws the grid and the sweeping beam over the picture. frac is the beam position from 0 (top) to 1 (bottom).
Public Sub Scan(a As Double, frac As Double)
    Dim k As Integer, y As Double, x As Double, sh As Double
    If a <= 0.01 Then Exit Sub
    SetBlend 1
    LineWidth 1
    For x = gx + 34 To gx + gw - 4 Step 34
        sh = 0.5 + 0.5 * Sin(tt * 3 + x * 0.04)
        SetAlpha a * (0.05 + 0.06 * sh)
        Line x, gy, x, gy + gh, AC
    Next
    For y = gy + 34 To gy + gh - 4 Step 34
        sh = 0.5 + 0.5 * Sin(tt * 3 - y * 0.05)
        SetAlpha a * (0.05 + 0.06 * sh)
        Line gx, y, gx + gw, y, AC
    Next
    y = gy + gh * frac
    For k = 0 To 27
        If y - k * 3 >= gy Then
            SetAlpha a * 0.2 * (28 - k) * (28 - k) / 784
            Rect gx, y - k * 3 - 3, gw, 3, AC
        End If
    Next
    For k = 1 To 6
        If y + k * 3 <= gy + gh Then
            SetAlpha a * 0.1 * (7 - k) / 6
            Rect gx, y + k * 3 - 1, gw, 3, AC
        End If
    Next
    LineWidth 5
    SetAlpha a * 0.18
    Line gx, y, gx + gw, y, AC
    LineWidth 2
    SetAlpha a * 0.7
    Line gx, y, gx + gw, y, &HC8F8FF
    LineWidth 1
    SetBlend 0
    SetAlpha 1
End Sub

