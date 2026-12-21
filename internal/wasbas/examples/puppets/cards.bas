' cards.bas - the full-screen cards of the 2D layer: the title card on the house-lit closed curtain with its glowing
' gilt lettering and the warming ring, the language card that names the new language in its own words while the curtain
' is shut, and the fallback banner. The show sets the public alphas.
Import util
Import tale
Import voice

Public Dim titleA, cardA, warmP As Double
Public Dim cardLang As Integer
Public Dim warming As Boolean
Dim gold As Integer = RGB(244, 192, 92)
Dim goldHi As Integer = RGB(255, 232, 170)
Dim cream As Integer = RGB(255, 244, 218)
Dim soft As Integer = RGB(222, 208, 184)
Dim ink As Integer = RGB(10, 8, 14)

' Centered draws text centred on x (the monospaced font is about 0.56 of the size wide).
Public Sub Centered(x As Double, y As Double, s As String, size As Integer, c As Integer)
    TextSize size
    DrawText x - Len(s) * size * 0.56 / 2, y, s, c
End Sub

' Halo draws a soft glow of rings in additive blending.
Public Sub Halo(x As Double, y As Double, r As Double, c As Integer, a As Double)
    Dim i As Integer
    SetBlend 1
    For i = 2 To 1 Step -1
        SetAlpha a * 0.2 * (3 - i)
        Circle x, y, r * (0.5 + 0.5 * i), c
    Next
    SetBlend 0
End Sub

' GlowText draws gilt lettering that glows: four additive copies a few pixels off, the letters, a light edge.
Sub GlowText(x As Double, y As Double, s As String, size As Integer, a As Double)
    Dim w As Double = Len(s) * size * 0.56 / 2
    Dim d As Double = size / 24.0
    TextSize size
    SetBlend 1
    SetAlpha a * 0.2
    DrawText x - w - d * 2, y, s, gold
    DrawText x - w + d * 2, y, s, gold
    DrawText x - w, y - d * 2, s, gold
    DrawText x - w, y + d * 2, s, gold
    SetBlend 0
    SetAlpha a
    DrawText x - w, y, s, gold
    SetAlpha a * 0.55
    DrawText x - w - 1, y - 1, s, goldHi
End Sub

' Plaque lays a soft dark backing of three nested panels, so lettering reads on the red velvet.
Sub Plaque(x As Double, y As Double, w As Double, h As Double, a As Double)
    Dim i As Integer
    For i = 0 To 5
        SetAlpha a * 0.11
        Ellipse x + w / 2, y + h / 2, w / 2 * (1 - i * 0.13), h / 2 * (1 - i * 0.13), ink
    Next
End Sub

' Ring draws the warming ring of n dots at (x, y); the first p of them are lit.
Sub Ring(x As Double, y As Double, n As Integer, p As Double, a As Double)
    Dim i As Integer
    Dim ang As Double
    For i = 0 To n - 1
        ang = i * 2 * PI / n - PI / 2
        If i < p * n Then
            SetAlpha a
            Circle x + 26 * Cos(ang), y + 26 * Sin(ang), 3.2, gold
        Else
            SetAlpha a * 0.5
            Circle x + 26 * Cos(ang), y + 26 * Sin(ang), 2.2, soft
        End If
    Next
    SetAlpha 1
End Sub

' DrawTitle is the opening card on the house-lit curtain: the title, a rule with a diamond, the line under it, the
' ring and, while the voice is made ready, its caption.
Public Sub DrawTitle(a As Double)
    If a <= 0 Then Exit Sub
    Plaque 320, 190, 640, 230, a
    GlowText 640, 232, "PUPPET STUDIO", 72, a
    SetAlpha a * 0.9
    Rect 440, 331, 170, 2, gold
    Rect 670, 331, 170, 2, gold
    Triangle 640, 322, 649, 332, 640, 342, gold
    Triangle 640, 322, 631, 332, 640, 342, gold
    SetAlpha a
    Centered 640, 350, "a tale told by a captain and his parrot", 24, cream
    SetAlpha a * 0.95
    Centered 640, 386, "five languages   -   speech made on this device", 16, soft
    Ring 640, 466, 24, warmP, a
    If warming Then
        Plaque 500, 500, 280, 50, a
        SetAlpha a
        Centered 640, 516, "warming up the voice", 18, cream
    End If
    SetAlpha 1
End Sub

' DrawCard is the language card: the curtain stays closed behind a dark veil, the language names itself in large gilt
' letters, and the ring under it shows how far the parrot's words are made.
Public Sub DrawCard(a As Double)
    If a <= 0 Then Exit Sub
    SetAlpha a * 0.6
    Rect 0, 0, 1280, 628, ink
    GlowText 640, 238, LangName(cardLang), 96, a
    SetAlpha a * 0.9
    Rect 520, 366, 100, 2, gold
    Rect 660, 366, 100, 2, gold
    Triangle 640, 358, 647, 367, 640, 376, gold
    Triangle 640, 358, 633, 367, 640, 376, gold
    SetAlpha a
    If mode = 1 AndAlso nVoice > 0 Then
        Centered 640, 392, LangCode(cardLang) & "   -   voice " & VoiceLabel(curVoice), 22, cream
    Else
        Centered 640, 392, LangCode(cardLang), 22, cream
    End If
    Ring 640, 470, 24, warmP, a
    Centered 640, 520, "the parrot is learning her words", 16, soft
    SetAlpha 1
End Sub

' DrawBanner draws the fallback notice at the top.
Public Sub DrawBanner(a As Double)
    Dim b As String = "Speech model not installed: silent rehearsal with subtitles"
    SetAlpha a * 0.72
    Rect 640 - 250, 12, 500, 28, ink
    SetAlpha a * 0.9
    Rect 640 - 250, 12, 3, 28, gold
    Centered 640, 19, b, 14, cream
    SetAlpha 1
End Sub
