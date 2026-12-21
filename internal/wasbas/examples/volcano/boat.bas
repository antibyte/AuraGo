' boat.bas - the fishing boat of Volcano Night: a dark hull with an upswept bow, a mast with a small lug sail and a
' lantern on a bow pole, each edge traced by a thin moonlight rim, bobbing on the swell. Below it lie a soft dark
' reflection and the lantern's warm glints on the water.
Import scene

' Rim draws a thin moonlit edge line.
Sub Rim(x0 As Double, y0 As Double, x1 As Double, y1 As Double)
    LineWidth 1
    Line x0, y0, x1, y1, Shade(&H7A8CC0, 1.0 * (1 - 0.6 * storm))
End Sub

' DrawBoat draws the boat, its reflection and the lantern's glints, and the lantern glow.
Public Sub DrawBoat()
    Dim j As Integer
    Dim b, lx, sw As Double
    Layer 1
    b = BOATY + 2 * Wave(st * 0.35)
    sw = 1.5 * Tri(st * 0.9)
    Triangle BOATX - 31, b - 9, BOATX + 37, b - 15, BOATX + 25, b + 8, &H2C2438
    Triangle BOATX - 31, b - 9, BOATX + 25, b + 8, BOATX - 20, b + 8, &H2C2438
    Rect BOATX - 14, b - 17, 15, 10, &H342C46
    Triangle BOATX - 3 + sw, b - 46, BOATX - 3, b - 15, BOATX - 24, b - 15, &H3A3250
    LineWidth 2
    Line BOATX - 3, b - 15, BOATX - 3 + sw, b - 48, &H2C2438
    Line BOATX + 35, b - 13, BOATX + 23, b - 30, &H2C2438
    Rim BOATX - 29, b - 8, BOATX + 35, b - 13
    Rim BOATX - 14, b - 17, BOATX + 1, b - 17
    Rim BOATX - 3 + sw, b - 46, BOATX - 24, b - 15
    Rim BOATX - 3 + sw, b - 48, BOATX - 3 + sw, b - 46
    Rim BOATX + 24, b + 7, BOATX + 35, b - 13
    LineWidth 1
    Rect LAMPX - 3, b - 31, 5, 9, &H2A1A10
    Circle LAMPX, b - 27, 3.2 + 0.5 * Tri(st * 6.3), &HFFF2C0
    Layer 0
    lx = LAMPX - (camX - HALFW)
    SetBlend 0
    SetAlpha 0.3
    LineWidth 3
    For j = 0 To 5
        Line lx - 29 + j * 2 + 2 * Tri(st * 2 + j), b + 9 + j * 3, lx + 12 - j * 3 + 2 * Tri(st * 2.3 + j), b + 9 + j * 3, &H05040A
    Next
    SetBlend 1
    LineWidth 2
    For j = 0 To 7
        SetAlpha 0.5 * (1 - j / 9.0) * (0.6 + 0.4 * Tri(st * 3.1 + j * 0.43))
        Line lx - 3 - j - 1.5 * Tri(st * 2 + j), b + 6 + j * 4, lx + 3 + j + 1.5 * Tri(st * 2 + j), b + 6 + j * 4, &HFFC870
    Next
    SetAlpha 1
    LineWidth 1
    SetBlend 0
    Layer 1
    DrawParticles lampL
End Sub
