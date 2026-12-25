' EISENFLUT - ui.bas: the instrument look (dark glass, cut corners, amber and cyan lines, glowing spaced
' headings) and immediate-mode widgets that mouse, keyboard and gamepad drive alike. scr is the current screen.
Import state
Import maths
Import texts
Import sfx
Public Const AMBER = 16756796
Public Const CYAN = 3988735
Public Const RED = 16725782
Public Const WHITE = 15199215
Public Const GREY = 8621726
Public Const GLASS = 462365
Public Dim scr, uiFocus As Integer
Public Dim uiT As Double ' real seconds on this screen
Public Dim uiUp, uiDown, uiLeft, uiRight, uiOk, uiBack, uiHot As Boolean
Dim uiClick, uiMoved As Boolean : Dim uiN, uiCount, lastMx, lastMy As Integer
Dim padWas(8) As Boolean

' UiGo changes the screen and restarts its entrance animation.
Public Sub UiGo(s As Integer)
    scr = s : uiT = 0 : uiFocus = 0 : uiCount = 0
End Sub

' PadEdge is True on the frame a pad button or stick direction goes down.
Function PadEdge(k As Integer, held As Boolean) As Boolean
    Dim hit As Boolean = held AndAlso Not padWas(k)
    padWas(k) = held
    Return hit
End Function

' UiPoll reads all menu input once per frame; widgets drawn afterwards use it.
Public Sub UiPoll()
    Dim pad As Boolean = JoyCount > 0 : uiUp = KeyHit(KEY_UP) Or KeyHit(KEY_W)
    uiDown = KeyHit(KEY_DOWN) Or KeyHit(KEY_S) : uiLeft = KeyHit(KEY_LEFT) Or KeyHit(KEY_A)
    uiRight = KeyHit(KEY_RIGHT) Or KeyHit(KEY_D) : uiOk = KeyHit(KEY_ENTER) Or KeyHit(KEY_SPACE)
    uiBack = KeyHit(KEY_ESCAPE) Or KeyHit(KEY_BACKSPACE)
    If PadEdge(0, pad AndAlso (JoyDown(12) OrElse JoyAxis(1) < -0.6)) Then uiUp = True
    If PadEdge(1, pad AndAlso (JoyDown(13) OrElse JoyAxis(1) > 0.6)) Then uiDown = True
    If PadEdge(2, pad AndAlso (JoyDown(14) OrElse JoyAxis(0) < -0.6)) Then uiLeft = True
    If PadEdge(3, pad AndAlso (JoyDown(15) OrElse JoyAxis(0) > 0.6)) Then uiRight = True
    If PadEdge(4, pad AndAlso JoyDown(0)) Then uiOk = True
    If PadEdge(5, pad AndAlso (JoyDown(1) OrElse JoyDown(9))) Then uiBack = True
    uiClick = MouseHit(1) : uiMoved = MouseX <> lastMx OrElse MouseY <> lastMy : lastMx = MouseX : lastMy = MouseY
    uiT += rdt
End Sub

' UiBegin moves the focus; sideways also uses left and right for that (screens without value rows).
Public Sub UiBegin(Optional sideways As Boolean = False)
    Dim d As Integer = 0
    If uiUp OrElse (sideways AndAlso uiLeft) Then d = -1
    If uiDown OrElse (sideways AndAlso uiRight) Then d = 1
    uiN = 0
    If d = 0 OrElse uiCount = 0 Then Exit Sub
    uiFocus = (uiFocus + d + uiCount) Mod uiCount : SfxUi X_UI
End Sub

Public Sub UiEnd()
    uiCount = uiN
End Sub

' UiZone registers a widget: hover and focus set uiHot, and it returns True when it is activated.
Public Function UiZone(x As Double, y As Double, w As Double, h As Double, Optional enabled As Boolean = True) As Boolean
    Dim id As Integer = uiN : uiN += 1
    Dim over As Boolean = MouseX >= x AndAlso MouseX < x + w AndAlso MouseY >= y AndAlso MouseY < y + h
    If over AndAlso uiMoved AndAlso uiFocus <> id Then
        uiFocus = id : SfxUi X_UI
    End If
    uiHot = uiFocus = id
    Dim hit As Boolean = (over AndAlso uiClick) OrElse (uiHot AndAlso uiOk)
    If Not hit Then Return False
    uiOk = False : uiClick = False : uiFocus = id : SfxUi If(enabled, X_UIOK, X_UINO)
    Return enabled
End Function

' UiW is the width of a string in the built-in monospace font (Consolas advance).
Public Function UiW(s As String, size As Integer) As Double
    Return Len(s) * size * 0.5498
End Function

' UiText draws with a shadow; align 0 left, 1 centred, 2 right.
Public Sub UiText(x As Double, y As Double, s As String, size As Integer, color As Integer, Optional align As Integer = 0, Optional alpha As Double = 1)
    Dim tx As Double = Int(x - UiW(s, size) * align * 0.5)
    TextSize size : SetAlpha alpha * 0.75 : DrawText tx + 2, y + 2, s, 0 : SetAlpha alpha
    DrawText tx, y, s, color : SetAlpha 1
End Sub

' UiPlate is the dark glass behind loose figures, so that they stay readable on snow.
Public Sub UiPlate(x As Double, y As Double, w As Double, h As Double, Optional alpha As Double = 0.42)
    SetAlpha alpha : Rect x, y, w, h, GLASS : SetAlpha 1
End Sub

' UiHead is a big heading: spaced letters with an additive halo. align as in UiText.
Public Sub UiHead(x As Double, y As Double, s As String, size As Integer, color As Integer, Optional align As Integer = 1, Optional space As Double = 0.25, Optional alpha As Double = 1)
    Dim i As Integer
    Dim pitch As Double = size * (0.55 + space)
    Dim left As Double = x - (Len(s) * pitch - size * space) * align * 0.5
    TextSize size
    For i = 1 To Len(s)
        Dim c As String = Mid(s, i, 1)
        Dim cx As Double = Int(left + (i - 1) * pitch)
        SetBlend 1 : SetAlpha 0.16 * alpha : DrawText cx - 3, y, c, color : DrawText cx + 3, y, c, color
        DrawText cx, y - 3, c, color : DrawText cx, y + 3, c, color : SetBlend 0 : SetAlpha alpha
        DrawText cx + 3, y + 3, c, 0 : DrawText cx, y, c, color
    Next
    SetAlpha 1
End Sub

' UiGlow draws a line with a soft additive halo.
Public Sub UiGlow(x1 As Double, y1 As Double, x2 As Double, y2 As Double, color As Integer, Optional alpha As Double = 1, Optional w As Double = 1.5)
    SetBlend 1 : LineWidth w * 4.5 : SetAlpha alpha * 0.16 : Line x1, y1, x2, y2, color : SetBlend 0
    LineWidth w : SetAlpha alpha : Line x1, y1, x2, y2, color
    SetAlpha 1 : LineWidth 1
End Sub

' UiArc draws the part a0 to a1 (radians, clockwise from the top) of a glowing ring.
Public Sub UiArc(cx As Double, cy As Double, r As Double, a0 As Double, a1 As Double, color As Integer, Optional w As Double = 2, Optional alpha As Double = 1)
    Dim i As Integer
    Dim n As Integer = Max(1, CInt(Int(Abs(a1 - a0) * r / 14)) + 1)
    Dim d As Double = (a1 - a0) / n
    For i = 0 To n - 1
        Dim a As Double = a0 + d * i
        UiGlow cx + SinR(a) * r, cy - CosR(a) * r, cx + SinR(a + d) * r, cy - CosR(a + d) * r, color, alpha, w
    Next
End Sub

' UiPanel is a dark glass plate with cut corners, a thin frame in the accent colour and tick marks.
Public Sub UiPanel(x As Double, y As Double, w As Double, h As Double, accent As Integer, Optional alpha As Double = 0.8, Optional c As Double = 14)
    Dim i As Integer : SetAlpha alpha : Rect x + c, y, w - 2 * c, h, GLASS : Rect x, y + c, c, h - 2 * c, GLASS
    Rect x + w - c, y + c, c, h - 2 * c, GLASS : Triangle x, y + c, x + c, y, x + c, y + c, GLASS
    Triangle x + w - c, y, x + w, y + c, x + w - c, y + c, GLASS : Triangle x, y + h - c, x + c, y + h - c, x + c, y + h, GLASS
    Triangle x + w - c, y + h - c, x + w, y + h - c, x + w - c, y + h, GLASS : SetAlpha 0.3 : Line x + c, y, x + w - c, y, accent
    Line x + w, y + c, x + w, y + h - c, accent : Line x + w - c, y + h, x + c, y + h, accent : Line x, y + h - c, x, y + c, accent
    For i = 1 To CInt(Int((w - 2 * c) / 12))
        Line x + c + i * 12, y + h - If(i Mod 5 = 0, 7, 4), x + c + i * 12, y + h - 1, accent
    Next
    SetAlpha 1 : UiGlow x, y + c, x + c, y, accent : UiGlow x + c, y, x + c + 46, y, accent, 1, 2
    UiGlow x + w - c, y + h, x + w, y + h - c, accent : UiGlow x + w - c - 46, y + h, x + w - c, y + h, accent, 1, 2
End Sub

' UiButton is a labelled plate; disabled ones can take the focus but not fire.
Public Function UiButton(x As Double, y As Double, w As Double, h As Double, label As String, Optional enabled As Boolean = True, Optional size As Integer = 22) As Boolean
    Dim hit As Boolean = UiZone(x, y, w, h, enabled)
    Dim hot As Double = If(uiHot, 1.0, 0.0)
    UiPanel x + hot * 8, y, w, h, If(uiHot, AMBER, CYAN), 0.72 + hot * 0.2, 10
    If uiHot Then
        SetBlend 1 : SetAlpha 0.14 + 0.05 * SinR(rt * 6) : Rect x + 18, y + 3, w - 20, h - 6, AMBER : SetBlend 0
        SetAlpha 1 : Triangle x - 12, y + h * 0.5 - 8, x - 1, y + h * 0.5, x - 12, y + h * 0.5 + 8, AMBER
    End If
    UiText x + w * 0.5 + hot * 8, y + (h - size) * 0.5, label, size, If(Not enabled, GREY, If(uiHot, AMBER, WHITE)), 1
    Return hit
End Function

' UiChoice is a value row; returns -1 or +1 when the value shall change, else 0.
Public Function UiChoice(x As Double, y As Double, w As Double, label As String, value As String) As Integer
    Dim hit As Boolean = UiZone(x, y, w, 40)
    Dim accent As Integer = If(uiHot, AMBER, CYAN)
    UiPanel x, y, w, 40, accent, If(uiHot, 0.95, 0.7), 8 : UiText x + 20, y + 10, label, 20, If(uiHot, AMBER, WHITE)
    UiText x + w - 160, y + 10, value, 20, WHITE, 1 : UiText x + w - 300, y + 10, "<", 20, accent, 1
    UiText x + w - 22, y + 10, ">", 20, accent, 1
    If uiHot AndAlso uiLeft Then
        SfxUi X_UI
        Return -1
    End If
    If uiHot AndAlso uiRight Then
        SfxUi X_UI
        Return 1
    End If
    If hit Then Return If(MouseX > x + w - 330 AndAlso MouseX < x + w - 160, -1, 1)
    Return 0
End Function

' UiWrap types out a paragraph of at most cols characters per line; shown limits the visible characters.
Public Function UiWrap(x As Double, y As Double, s As String, cols As Integer, size As Integer, color As Integer, Optional shown As Integer = 9999, Optional centre As Boolean = False) As Double
    Dim words() As String = Split(s & " ", " ")
    Dim row As String = "" : Dim i As Integer : Dim yy As Double = y : Dim rest As Integer = shown
    For i = 0 To UBound(words)
        If row <> "" AndAlso (i = UBound(words) OrElse Len(row) + 1 + Len(words(i)) > cols) Then
            If rest > 0 Then UiText x, yy, Left(row, rest), size, color, If(centre, 1, 0)
            rest -= Len(row) : yy += size * 1.5 : row = ""
        End If
        row = If(row = "", words(i), row & " " & words(i))
    Next
    Return yy
End Function

' Dots writes a whole number with thousands separators of the language.
Public Function Dots(n As Integer) As String
    Dim s As String = "" & n
    Dim i As Integer = Len(s) - 3
    Do While i > 0
        s = Left(s, i) & TX(".", ",") & Mid(s, i + 1) : i -= 3
    Loop
    Return s
End Function
