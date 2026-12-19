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
    For k = 0 To 9
        If y - k * 5 >= gy Then
            SetAlpha a * 0.16 * (10 - k) / 10
            Rect gx, y - k * 5 - 4, gw, 5, AC
        End If
    Next
    LineWidth 2
    SetAlpha a * 0.95
    Line gx, y, gx + gw, y, &HC8F8FF
    LineWidth 1
    SetBlend 0
    SetAlpha 1
End Sub

