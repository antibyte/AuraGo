' layout.bas - where a star is drawn. The recipe gives every note a position (px, py, pz). For legibility the picture
' moves it a little: no star closer to a sun than MINSUN (1.6 times the sun's visible radius, direction kept), and no
' two stars closer than SEP, so that all stars can be told apart and counted. The assignment (sunOf), the memberships
' and the search ranking are not touched: this is layout only.
Import Notes
Import Galaxy
Public Const MINSUN = 1.9
Public Const SEP = 0.9
Public Dim tgx(MAXN - 1) As Double, tgy(MAXN - 1) As Double, tgz(MAXN - 1) As Double

' Away pushes point i from (ox, oy, oz) out to a distance of at least dmin, along the line between them.
Sub Away(i As Integer, ox As Double, oy As Double, oz As Double, dmin As Double)
    Dim dx As Double = tgx(i) - ox, dy As Double = tgy(i) - oy, dz As Double = tgz(i) - oz, d As Double
    d = Sqr(dx * dx + dy * dy + dz * dz)
    If d >= dmin Then Exit Sub
    If d < 0.001 Then
        dx = Cos(i * 2.4): dy = Sin(i * 1.7) * 0.5: dz = Sin(i * 2.4): d = Sqr(dx * dx + dy * dy + dz * dz)
    End If
    tgx(i) = ox + dx / d * dmin: tgy(i) = oy + dy / d * dmin: tgz(i) = oz + dz / d * dmin
End Sub

' LayoutNote sets the drawn target of note i. Notes are laid out in order, so the earlier ones are already fixed.
Public Sub LayoutNote(i As Integer)
    Dim pass As Integer, t As Integer, j As Integer
    tgx(i) = SUNR * px(i): tgy(i) = SUNR * py(i): tgz(i) = SUNR * pz(i)
    For pass = 1 To 4
        For j = 0 To i - 1
            Away i, tgx(j), tgy(j), tgz(j), SEP
        Next
        For t = 0 To NTH - 1
            Away i, SUNR * sunV(t * 3), SUNR * sunV(t * 3 + 1), SUNR * sunV(t * 3 + 2), MINSUN
        Next
    Next
End Sub
