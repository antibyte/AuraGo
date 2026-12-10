' qbscreen.bas: the QB graphics screen of the prelude (P4c Part F, F.2,
' CR-F18, CR-F19). The parser turns the QB graphics statements into calls of
' these procedures (ast.QBCallStmt), the QB builtin Point calls __QbPoint, and
' the export wb_qb_flush calls __QbFlush once after the run. The framebuffer
' and the palette are Strings: one unit per pixel (a palette index) and three
' units (R, G, B, 0-255) for each of the 256 palette entries. F3a: SCREEN,
' PSET, PRESET, LINE, CIRCLE, PAINT, PALETTE, POINT and the frame sync WAIT;
' F3b adds DRAW and the text of the graphics modes. The file is modern BASIC:
' every procedure is Private and uses only __Raise, the __Pix intrinsics and
' modern builtins.

' The screen state. In SCREEN 0, __qbMode, __qbW, __qbH and __qbColours are 0,
' so the fast paths of PSET and POINT need no mode test of their own.
' __qbCellH, __qbRows, __qbCols, __qbRow and __qbCol are the text grid and
' the text cursor of the graphics modes (F3b).
Private __qbMode As Integer
Private __qbW As Integer
Private __qbH As Integer
Private __qbColours As Integer
Private __qbPix As String
Private __qbPal As String
Private __qbDirty As Boolean
Private __qbFore As Integer
Private __qbBack As Integer
Private __qbLastX As Integer
Private __qbLastY As Integer
Private __qbCellH As Integer
Private __qbRows As Integer
Private __qbCols As Integer
Private __qbRow As Integer
Private __qbCol As Integer

' The font of the text (F3b): __qbFont holds one unit per glyph row, 8 per
' glyph, and __qbFontMap the 20 units of glyphs 95-114; both stay "" until
' the first glyph is drawn. __qbDrawS, __qbDrawA, __qbDrawT and __qbDrawC
' are the DRAW scale, angle, turn angle and colour (-1: the foreground);
' every SCREEN resets them (CR-F20).
Private __qbFont As String
Private __qbFontMap As String
Private __qbDrawS As Integer
Private __qbDrawA As Integer
Private __qbDrawT As Integer
Private __qbDrawC As Integer

' SCREEN m: 0 is the text console; 1, 2, 7, 9, 12 and 13 are the graphics
' modes of F.2. Any other mode raises error 5. SCREEN 0 after a graphics mode
' hides the QB screen; SCREEN 0 in SCREEN 0 does nothing.
Private Sub __QbScreen(m As Integer)
    Select Case m
        Case 0
            If __qbMode <> 0 Then
                __qbMode = 0
                __qbW = 0
                __qbH = 0
                __qbColours = 0
                __qbDirty = False
                __PixPresent("", 0, 0, "")
            End If
        Case 1
            __QbSetMode(1, 320, 200, 4, 3, 8)
        Case 2
            __QbSetMode(2, 640, 200, 2, 1, 8)
        Case 7
            __QbSetMode(7, 320, 200, 16, 15, 8)
        Case 9
            __QbSetMode(9, 640, 350, 16, 15, 14)
        Case 12
            __QbSetMode(12, 640, 480, 16, 15, 16)
        Case 13
            __QbSetMode(13, 320, 200, 256, 15, 8)
        Case Else
            __Raise(5)
    End Select
End Sub

' __QbSetMode starts a graphics mode fresh, even when it is the current one:
' every pixel 0, the default palette, the start foreground, background 0,
' the text cursor at row 1, column 1 and the last point in the middle. The
' pixel and palette Strings are reused when their size fits.
Private Sub __QbSetMode(m As Integer, w As Integer, h As Integer, colours As Integer, fore As Integer, cellH As Integer)
    __qbMode = m
    __qbW = w
    __qbH = h
    __qbColours = colours
    __qbCellH = cellH
    __qbRows = h \ cellH
    __qbCols = w \ 8
    If Len(__qbPix) = w * h Then
        __PixFill(__qbPix, 0, w * h, 0)
    Else
        __qbPix = __PixNew(w * h)
    End If
    If Len(__qbPal) <> 768 Then __qbPal = __PixNew(768)
    __QbDefaultPal()
    __qbFore = fore
    __qbBack = 0
    __qbRow = 1
    __qbCol = 1
    __qbDrawS = 4
    __qbDrawA = 0
    __qbDrawT = 0
    __qbDrawC = -1
    __qbLastX = w \ 2
    __qbLastY = h \ 2
    __qbDirty = True
End Sub

' __QbDefaultPal sets the default palette of the current mode (CR-F19). Mode
' 1 is black, 55FFFF, FF55FF, FFFFFF; mode 2 is black, FFFFFF; modes 7, 9, 12
' and 13 start with the 16 CGA colours. Mode 13 adds a grey ramp (16-31) and
' a hue table (32-247): 9 blocks of 24 hues (blue, magenta, red, yellow,
' green, cyan, 4 steps each). The block sets the highest channel (255, 113,
' 65 for blocks 0-2, 3-5, 6-8) and the lowest (0, 1/2 or 3/4 of it, by block
' mod 3). All other entries are black.
Private Sub __QbDefaultPal()
    __PixFill(__qbPal, 0, 768, 0)
    If __qbMode = 1 Then
        __QbRgb(1, 85, 255, 255)
        __QbRgb(2, 255, 85, 255)
        __QbRgb(3, 255, 255, 255)
        Exit Sub
    End If
    If __qbMode = 2 Then
        __QbRgb(1, 255, 255, 255)
        Exit Sub
    End If
    Dim i As Integer, hi As Integer, g As Integer
    For i = 0 To 15
        hi = (i \ 8) * 85
        g = ((i \ 2) Mod 2) * 170 + hi
        If i = 6 Then g = 85
        __QbRgb(i, ((i \ 4) Mod 2) * 170 + hi, g, (i Mod 2) * 170 + hi)
    Next
    If __qbMode <> 13 Then Exit Sub
    For i = 16 To 31
        __QbRgb(i, (i - 16) * 17, (i - 16) * 17, (i - 16) * 17)
    Next
    Dim blk As Integer, h As Integer, f As Integer, lo As Integer, up As Integer, dn As Integer
    For i = 32 To 247
        blk = (i - 32) \ 24
        h = (i - 32) Mod 24
        f = h Mod 4
        hi = 255
        If blk >= 3 Then hi = 113
        If blk >= 6 Then hi = 65
        lo = 0
        If blk Mod 3 = 1 Then lo = hi \ 2
        If blk Mod 3 = 2 Then lo = (hi * 3) \ 4
        up = lo + ((hi - lo) * f) \ 4
        dn = hi - ((hi - lo) * f) \ 4
        Select Case h \ 4
            Case 0
                __QbRgb(i, up, lo, hi)
            Case 1
                __QbRgb(i, hi, lo, dn)
            Case 2
                __QbRgb(i, hi, up, lo)
            Case 3
                __QbRgb(i, dn, hi, lo)
            Case 4
                __QbRgb(i, lo, hi, up)
            Case Else
                __QbRgb(i, lo, dn, hi)
        End Select
    Next
End Sub

' __QbRgb sets palette entry i to r, g, b (0-255).
Private Sub __QbRgb(i As Integer, r As Integer, g As Integer, b As Integer)
    __PixSet(__qbPal, 3 * i, r)
    __PixSet(__qbPal, 3 * i + 1, g)
    __PixSet(__qbPal, 3 * i + 2, b)
End Sub

' __QbInk is the colour c, or dflt when c is -1 (omitted). In SCREEN 0 and
' for a colour outside 0 to the colour count - 1 it raises error 5.
Private Function __QbInk(c As Integer, dflt As Integer) As Integer
    If __qbMode = 0 Then __Raise(5)
    If c = -1 Then Return dflt
    If c < 0 OrElse c >= __qbColours Then __Raise(5)
    Return c
End Function

' __QbInkArg is the colour argument c of a graphics statement: dflt when the
' statement omitted it (given is False, the value of c is ignored), else c. In
' SCREEN 0 and for a given colour outside 0 to the colour count - 1 it raises
' error 5, so an explicit -1 is an error and not "omitted".
Private Function __QbInkArg(c As Integer, dflt As Integer, given As Boolean) As Integer
    If __qbMode = 0 Then __Raise(5)
    If Not given Then Return dflt
    If c < 0 OrElse c >= __qbColours Then __Raise(5)
    Return c
End Function

' PSET and PRESET [STEP](x, y)[, c], the hot path of pixel demos (CR-F18).
' Flags: 1 STEP, 2 PRESET (an omitted colour is the background), 4 colour
' omitted. Without
' flags and with a colour in range it costs two roundings, three tests, two
' stores of the last point, four bound tests and one store; STEP, PRESET, an
' omitted or bad colour and SCREEN 0 (where __qbColours is 0) take the slow
' branch. No call, no loop, no allocation.
Private Sub __QbPSet(x As Single, y As Single, c As Integer, flags As Integer)
    Dim px As Integer = CInt(x)
    Dim py As Integer = CInt(y)
    Dim col As Integer = c
    If flags <> 0 OrElse col < 0 OrElse col >= __qbColours Then
        If __qbMode = 0 Then __Raise(5)
        If (flags And 1) <> 0 Then
            px = px + __qbLastX
            py = py + __qbLastY
        End If
        If (flags And 2) <> 0 Then
            col = __QbInkArg(c, __qbBack, (flags And 4) = 0)
        Else
            col = __QbInkArg(c, __qbFore, (flags And 4) = 0)
        End If
    End If
    __qbLastX = px
    __qbLastY = py
    If px >= 0 AndAlso px < __qbW AndAlso py >= 0 AndAlso py < __qbH Then
        __PixSet(__qbPix, py * __qbW + px, col)
        __qbDirty = True
    End If
End Sub

' __QbPlot sets one pixel; pixels outside the screen are clipped.
Private Sub __QbPlot(x As Integer, y As Integer, col As Integer)
    If x >= 0 AndAlso x < __qbW AndAlso y >= 0 AndAlso y < __qbH Then
        __PixSet(__qbPix, y * __qbW + x, col)
        __qbDirty = True
    End If
End Sub

' LINE [[STEP](x1, y1)]-[STEP](x2, y2)[, [c][, [B|BF][, style]]]. Flags: 1 the
' first point is omitted (the last point is used), 2 STEP on the first point
' (relative to the last point), 4 STEP on the second point (relative to the
' first). box: 0 a line, 1 B (four edges, each with its own style counter,
' CR-F19), 2 BF (filled, no style). style -1 (omitted) is solid. Flag 8: the
' colour is omitted. The second point becomes the last point.
Private Sub __QbLine(x1 As Single, y1 As Single, x2 As Single, y2 As Single, c As Integer, box As Integer, style As Integer, flags As Integer)
    If __qbMode = 0 Then __Raise(5)
    Dim fx As Integer = __qbLastX
    Dim fy As Integer = __qbLastY
    If (flags And 1) = 0 Then
        fx = CInt(x1)
        fy = CInt(y1)
        If (flags And 2) <> 0 Then
            fx = fx + __qbLastX
            fy = fy + __qbLastY
        End If
    End If
    Dim tx As Integer = CInt(x2)
    Dim ty As Integer = CInt(y2)
    If (flags And 4) <> 0 Then
        tx = tx + fx
        ty = ty + fy
    End If
    Dim col As Integer = __QbInkArg(c, __qbFore, (flags And 8) = 0)
    Dim st As Integer = style And 65535
    __qbLastX = tx
    __qbLastY = ty
    Select Case box
        Case 1
            __QbSeg(fx, fy, tx, fy, col, st)
            __QbSeg(fx, ty, tx, ty, col, st)
            __QbSeg(fx, fy, fx, ty, col, st)
            __QbSeg(tx, fy, tx, ty, col, st)
        Case 2
            __QbBox(fx, fy, tx, ty, col)
        Case Else
            __QbSeg(fx, fy, tx, ty, col, st)
    End Select
End Sub

' __QbSeg draws the integer Bresenham line from (x1, y1) to (x2, y2), both
' ends included. Pixel k, counted from the first point, is drawn when bit
' 15 - (k Mod 16) of st is set; 65535 is solid.
Private Sub __QbSeg(x1 As Integer, y1 As Integer, x2 As Integer, y2 As Integer, col As Integer, st As Integer)
    Dim dx As Integer = Abs(x2 - x1)
    Dim dy As Integer = -Abs(y2 - y1)
    Dim sx As Integer = 1
    Dim sy As Integer = 1
    If x2 < x1 Then sx = -1
    If y2 < y1 Then sy = -1
    Dim e As Integer = dx + dy
    Dim e2 As Integer
    Dim bit As Integer = 32768
    Dim x As Integer = x1
    Dim y As Integer = y1
    Do
        If (st And bit) <> 0 Then __QbPlot(x, y, col)
        If x = x2 AndAlso y = y2 Then Exit Do
        e2 = 2 * e
        If e2 >= dy Then
            e = e + dy
            x = x + sx
        End If
        If e2 <= dx Then
            e = e + dx
            y = y + sy
        End If
        bit = bit \ 2
        If bit = 0 Then bit = 32768
    Loop
End Sub

' __QbBox fills the rectangle between two corners, clipped to the screen.
Private Sub __QbBox(x1 As Integer, y1 As Integer, x2 As Integer, y2 As Integer, col As Integer)
    Dim lx As Integer = Max(Min(x1, x2), 0)
    Dim hx As Integer = Min(Max(x1, x2), __qbW - 1)
    Dim ly As Integer = Max(Min(y1, y2), 0)
    Dim hy As Integer = Min(Max(y1, y2), __qbH - 1)
    If lx > hx OrElse ly > hy Then Exit Sub
    Dim y As Integer
    For y = ly To hy
        __PixFill(__qbPix, y * __qbW + lx, hx - lx + 1, col)
    Next
    __qbDirty = True
End Sub

' CIRCLE [STEP](x, y), r[, [c][, [start][, [end][, aspect]]]]. Flags: 1 STEP,
' 2 start given, 4 end given, 8 aspect given, 16 colour omitted. The default aspect is
' (4/3)(h/w) (CR-F16). The outline (CR-F19) has the semi-axes a = CInt(rx)
' and b = CInt(ry): for each column i in 0..a the row CInt(b * Sqr(a^2 - i^2)
' / a), and for each row j in 0..b the column CInt(a * Sqr(b^2 - j^2) / b),
' mirrored into the four quadrants. Angles are radians, counter-clockwise
' with y up; a negative angle also draws a radius line. The centre becomes
' the last point.
Private Sub __QbCircle(x As Single, y As Single, r As Single, c As Integer, startAngle As Single, endAngle As Single, aspect As Single, flags As Integer)
    If __qbMode = 0 Then __Raise(5)
    Dim cx As Integer = CInt(x)
    Dim cy As Integer = CInt(y)
    If (flags And 1) <> 0 Then
        cx = cx + __qbLastX
        cy = cy + __qbLastY
    End If
    Dim col As Integer = __QbInkArg(c, __qbFore, (flags And 16) = 0)
    If r < 0 Then __Raise(5)
    Dim asp As Double = (4 * __qbH) / (3 * __qbW)
    If (flags And 8) <> 0 Then
        If aspect < 0 Then __Raise(5)
        asp = aspect
    End If
    Dim rx As Double = r
    Dim ry As Double = r
    If asp < 1 Then
        ry = r * asp
    Else
        rx = r / asp
    End If
    Dim a As Integer = CInt(rx)
    Dim b As Integer = CInt(ry)
    __qbLastX = cx
    __qbLastY = cy
    Dim twoPi As Double = 6.283185307179586
    Dim s As Double = 0
    Dim e As Double = twoPi
    If (flags And 2) <> 0 Then s = startAngle
    If (flags And 4) <> 0 Then e = endAngle
    Dim arc As Boolean = (flags And 6) <> 0
    Dim sLine As Boolean = s < 0
    Dim eLine As Boolean = e < 0
    s = Abs(s)
    e = Abs(e)
    If s > twoPi Then s = twoPi
    If e > twoPi Then e = twoPi
    Dim i As Integer, j As Integer
    For i = 0 To a
        j = b
        If a > 0 Then j = CInt(b * Sqr(CDbl(a) * a - CDbl(i) * i) / a)
        __QbArc4(cx, cy, i, j, col, arc, s, e)
    Next
    For j = 0 To b
        i = a
        If b > 0 Then i = CInt(a * Sqr(CDbl(b) * b - CDbl(j) * j) / b)
        __QbArc4(cx, cy, i, j, col, arc, s, e)
    Next
    If sLine Then __QbSeg(cx, cy, cx + CInt(a * Cos(s)), cy - CInt(b * Sin(s)), col, 65535)
    If eLine Then __QbSeg(cx, cy, cx + CInt(a * Cos(e)), cy - CInt(b * Sin(e)), col, 65535)
End Sub

' __QbArc4 plots the four mirror points (+-i, +-j) of the outline around
' (cx, cy), j pointing up; with arc only those on the arc from s to e.
Private Sub __QbArc4(cx As Integer, cy As Integer, i As Integer, j As Integer, col As Integer, arc As Boolean, s As Double, e As Double)
    If Not arc Then
        __QbPlot(cx + i, cy - j, col)
        __QbPlot(cx - i, cy - j, col)
        __QbPlot(cx + i, cy + j, col)
        __QbPlot(cx - i, cy + j, col)
        Exit Sub
    End If
    If __QbInArc(__QbAngle(i, j), s, e) Then __QbPlot(cx + i, cy - j, col)
    If __QbInArc(__QbAngle(-i, j), s, e) Then __QbPlot(cx - i, cy - j, col)
    If __QbInArc(__QbAngle(i, -j), s, e) Then __QbPlot(cx + i, cy + j, col)
    If __QbInArc(__QbAngle(-i, -j), s, e) Then __QbPlot(cx - i, cy + j, col)
End Sub

' __QbAngle is the angle of (dx, dy) in [0, 2 pi), counter-clockwise from the
' positive x axis with dy pointing up; (0, 0) is 0.
Private Function __QbAngle(dx As Integer, dy As Integer) As Double
    If dx = 0 Then
        If dy > 0 Then Return 1.5707963267948966
        If dy < 0 Then Return 4.71238898038469
        Return 0
    End If
    Dim t As Double = Atn(CDbl(dy) / dx)
    If dx < 0 Then Return t + 3.141592653589793
    If dy < 0 Then Return t + 6.283185307179586
    Return t
End Function

' __QbInArc reports whether the angle t (0 <= t < 2 pi) lies on the arc that
' runs counter-clockwise from s to e (both 0..2 pi). Angle 0 also counts as
' 2 pi, so an arc that ends at 2 pi includes it.
Private Function __QbInArc(t As Double, s As Double, e As Double) As Boolean
    If s > e Then Return t >= s OrElse t <= e
    Return (t >= s AndAlso t <= e) OrElse (t = 0 AndAlso e >= 6.283185307179586)
End Function

' PAINT [STEP](x, y)[, [c][, border]]. Flags: 1 STEP, 2 colour omitted, 4
' border omitted. It fills the 4-connected
' region around the point whose pixels have neither the border colour
' (default: the paint colour) nor the paint colour (CR-F19), with an explicit
' stack of pixel indexes. Nothing happens when the start pixel is off the
' screen or has one of these colours. The point becomes the last point.
Private Sub __QbPaint(x As Single, y As Single, c As Integer, border As Integer, flags As Integer)
    If __qbMode = 0 Then __Raise(5)
    Dim px As Integer = CInt(x)
    Dim py As Integer = CInt(y)
    If (flags And 1) <> 0 Then
        px = px + __qbLastX
        py = py + __qbLastY
    End If
    Dim col As Integer = __QbInkArg(c, __qbFore, (flags And 2) = 0)
    Dim bd As Integer = __QbInkArg(border, col, (flags And 4) = 0)
    __qbLastX = px
    __qbLastY = py
    If px < 0 OrElse px >= __qbW OrElse py < 0 OrElse py >= __qbH Then Exit Sub
    Dim w As Integer = __qbW
    Dim total As Integer = w * __qbH
    Dim p As Integer = py * w + px
    Dim v As Integer = __PixGet(__qbPix, p)
    If v = bd OrElse v = col Then Exit Sub
    Dim stk() As Integer
    Dim cap As Integer = 256
    ReDim stk(cap - 1)
    stk(0) = p
    Dim n As Integer = 1
    __PixSet(__qbPix, p, col)
    Dim q As Integer, k As Integer
    Do While n > 0
        n = n - 1
        p = stk(n)
        For k = 0 To 3
            q = -1
            Select Case k
                Case 0
                    If p Mod w > 0 Then q = p - 1
                Case 1
                    If p Mod w < w - 1 Then q = p + 1
                Case 2
                    If p >= w Then q = p - w
                Case Else
                    If p + w < total Then q = p + w
            End Select
            If q >= 0 Then
                v = __PixGet(__qbPix, q)
                If v <> bd AndAlso v <> col Then
                    __PixSet(__qbPix, q, col)
                    If n = cap Then
                        cap = cap * 2
                        ReDim Preserve stk(cap - 1)
                    End If
                    stk(n) = q
                    n = n + 1
                End If
            End If
        Next
    Loop
    __qbDirty = True
End Sub

' DRAW s (F.2, CR-F20): the command list of section 4.8. Letters may be in
' either case; spaces and semicolons between commands are skipped.
'   U D L R E F G H [n]   move n units (default 1): up, down, left, right,
'                         up-right, down-right, down-left, up-left
'   M x,y                 move to (x, y), or by (x, y) when x has a sign
'   B, N                  prefixes of the next move: move without drawing;
'                         draw, then return to the start
'   C n                   the DRAW colour
'   S n                   the scale, 1-255: a unit is n / 4 pixels
'   A n, TA n             the angle in quarter turns (0-3) and the turn
'                         angle in degrees (-360 to 360), added and applied
'                         counter-clockwise to every move but an absolute M
'   P c,b                 PAINT from the pen with colour c up to border b
' The pen is the last point. S, A, TA and C stay set until the next SCREEN.
' X (a substring, which needs VARPTR$), = and every other letter raise
' error 5, and so does a missing or out-of-range number.
Private Sub __QbDraw(s As String)
    If __qbMode = 0 Then __Raise(5)
    Dim i As Integer = 0
    Dim u As Integer, dx As Integer, dy As Integer, k As Integer, mx As Integer, my As Integer
    Dim blank As Boolean = False
    Dim ret As Boolean = False
    Dim rel As Boolean
    Do While i < Len(s)
        u = __PixGet(s, i)
        i = i + 1
        If u >= 97 AndAlso u <= 122 Then u = u - 32
        dx = 0
        dy = 0
        Select Case u
            Case 32, 59
                ' a separator
            Case 66
                blank = True
            Case 78
                ret = True
            Case 85
                dy = -1
            Case 68
                dy = 1
            Case 76
                dx = -1
            Case 82
                dx = 1
            Case 69
                dx = 1
                dy = -1
            Case 70
                dx = 1
                dy = 1
            Case 71
                dx = -1
                dy = 1
            Case 72
                dx = -1
                dy = -1
            Case 77
                k = __QbDrawPeek(s, i)
                rel = (k = 43 OrElse k = 45)
                mx = __QbDrawNum(s, i, True, -1)
                If __QbDrawPeek(s, i) <> 44 Then __Raise(5)
                i = i + 1
                my = __QbDrawNum(s, i, True, -1)
                If rel Then
                    __QbDrawRel(mx, my, blank, ret)
                Else
                    __QbDrawTo(mx, my, blank, ret)
                End If
                blank = False
                ret = False
            Case 67
                __qbDrawC = __QbInk(__QbDrawNum(s, i, False, -1), 0)
            Case 83
                k = __QbDrawNum(s, i, False, -1)
                If k < 1 OrElse k > 255 Then __Raise(5)
                __qbDrawS = k
            Case 65
                k = __QbDrawNum(s, i, False, -1)
                If k > 3 Then __Raise(5)
                __qbDrawA = k
            Case 84
                If i >= Len(s) OrElse (__PixGet(s, i) Or 32) <> 97 Then __Raise(5)
                i = i + 1
                k = __QbDrawNum(s, i, True, -1)
                If k < -360 OrElse k > 360 Then __Raise(5)
                __qbDrawT = k
            Case 80
                k = __QbDrawNum(s, i, False, -1)
                If __QbDrawPeek(s, i) <> 44 Then __Raise(5)
                i = i + 1
                __QbPaint(__qbLastX, __qbLastY, k, __QbDrawNum(s, i, False, -1), 0)
            Case Else
                __Raise(5)
        End Select
        If dx <> 0 OrElse dy <> 0 Then
            k = __QbDrawNum(s, i, False, 1)
            __QbDrawRel(dx * k, dy * k, blank, ret)
            blank = False
            ret = False
        End If
    Loop
End Sub

' __QbDrawPeek skips the spaces of s from the 0-based index i and returns
' the unit there, or -1 at the end of s.
Private Function __QbDrawPeek(s As String, ByRef i As Integer) As Integer
    Do While i < Len(s)
        If __PixGet(s, i) <> 32 Then Return __PixGet(s, i)
        i = i + 1
    Loop
    Return -1
End Function

' __QbDrawNum reads a DRAW number at the 0-based index i of s after spaces:
' an optional sign when signed, then decimal digits (at most 32767), and
' moves i past it. Without digits it returns dflt; it raises error 5 when a
' sign has no digits or dflt is -1 (the number is required).
Private Function __QbDrawNum(s As String, ByRef i As Integer, signed As Boolean, dflt As Integer) As Integer
    Dim u As Integer = __QbDrawPeek(s, i)
    Dim sg As Boolean = False
    Dim neg As Boolean = False
    If signed AndAlso (u = 43 OrElse u = 45) Then
        sg = True
        neg = (u = 45)
        i = i + 1
    End If
    Dim v As Integer = 0
    Dim d As Integer = 0
    Do While i < Len(s)
        u = __PixGet(s, i)
        If u < 48 OrElse u > 57 Then Exit Do
        v = v * 10 + u - 48
        If v > 32767 Then __Raise(5)
        d = d + 1
        i = i + 1
    Loop
    If d = 0 Then
        If sg OrElse dflt = -1 Then __Raise(5)
        Return dflt
    End If
    If neg Then Return -v
    Return v
End Function

' __QbDrawRel moves the pen by (ux, uy) units: turned counter-clockwise by
' A * 90 + TA degrees (quarter turns exactly, other angles with Cos and
' Sin), scaled by S / 4 and rounded half to even (CR-F20).
Private Sub __QbDrawRel(ux As Integer, uy As Integer, blank As Boolean, ret As Boolean)
    Dim deg As Integer = (__qbDrawA * 90 + __qbDrawT) Mod 360
    If deg < 0 Then deg = deg + 360
    Dim rx As Double = ux
    Dim ry As Double = uy
    Dim t As Double
    Select Case deg
        Case 0
            ' no turn
        Case 90
            rx = uy
            ry = -ux
        Case 180
            rx = -ux
            ry = -uy
        Case 270
            rx = -uy
            ry = ux
        Case Else
            t = deg * 3.141592653589793 / 180
            rx = ux * Cos(t) + uy * Sin(t)
            ry = uy * Cos(t) - ux * Sin(t)
    End Select
    __QbDrawTo(__qbLastX + CInt(rx * __qbDrawS / 4), __qbLastY + CInt(ry * __qbDrawS / 4), blank, ret)
End Sub

' __QbDrawTo moves the pen to (x, y): with a solid line in the DRAW colour
' (the foreground when C was not given) unless blank, and back to the
' start when ret.
Private Sub __QbDrawTo(x As Integer, y As Integer, blank As Boolean, ret As Boolean)
    If Not blank Then __QbSeg(__qbLastX, __qbLastY, x, y, __QbInk(__qbDrawC, __qbFore), 65535)
    If ret Then Exit Sub
    __qbLastX = x
    __qbLastY = y
End Sub

' PALETTE attr, rgb sets one entry from &H00BBGGRR with 6-bit components;
' each becomes v * 4 + v \ 16 (0-63 to 0-255). PALETTE without arguments
' (flags 1) restores the mode's default palette. attr must lie in 0 to the
' colour count - 1 and rgb in 0 to &H3F3F3F with no component above 63,
' otherwise error 5. The pixels keep their indexes and change colour.
Private Sub __QbPalette(attr As Integer, colour As Integer, flags As Integer)
    If __qbMode = 0 Then __Raise(5)
    If (flags And 1) <> 0 Then
        __QbDefaultPal()
        __qbDirty = True
        Exit Sub
    End If
    If attr < 0 OrElse attr >= __qbColours Then __Raise(5)
    If colour < 0 OrElse colour > &H3F3F3F Then __Raise(5)
    Dim r As Integer = colour Mod 256
    Dim g As Integer = (colour \ 256) Mod 256
    Dim b As Integer = colour \ 65536
    If r > 63 OrElse g > 63 Then __Raise(5)
    __QbRgb(attr, r * 4 + r \ 16, g * 4 + g \ 16, b * 4 + b \ 16)
    __qbDirty = True
End Sub

' POINT(x, y): the palette index of the pixel, or -1 outside the screen. In
' SCREEN 0 __qbW is 0, so every point takes the branch that raises error 5.
Private Function __QbPoint(x As Single, y As Single) As Integer
    Dim px As Integer = CInt(x)
    Dim py As Integer = CInt(y)
    If px < 0 OrElse px >= __qbW OrElse py < 0 OrElse py >= __qbH Then
        If __qbMode = 0 Then __Raise(5)
        Return -1
    End If
    Return __PixGet(__qbPix, py * __qbW + px)
End Function

' WAIT &H3DA, 8[, x] is the frame sync of QB demos (CR-F18): it shows the
' frame now and waits for the next display frame with Flip, which counts
' toward the frame limit. With bit 3 of x set (the first line of the classic
' pair WAIT &H3DA, 8, 8 / WAIT &H3DA, 8) it returns at once, so the pair
' costs one frame.
Private Sub __QbWait(x As Integer)
    If (x And 8) <> 0 Then Exit Sub
    __QbFlush()
    Flip
End Sub

' The text of the graphics modes (F.2, CR-F20). When the program includes
' this module, lowering sends CLS, COLOR, LOCATE and the PRINT pieces here
' (lower/qb_redirect.go). In SCREEN 0 each procedure forwards to the
' console with the rules of qb.bas; this file is not a QB file, so its
' Print, Cls, Color and Locate go straight to the console imports.
' __QbScrCls, __QbScrColor and __QbScrLocate take the parameters of
' qb.__QbCls, __QbColor and __QbLocate.

' CLS [n]: -1 means omitted; 0, 1 and 2 all clear, any other value raises
' error 5. A graphics mode fills the screen with the background and puts
' the text cursor at row 1, column 1.
Private Sub __QbScrCls(mode As Integer)
    If mode < -1 OrElse mode > 2 Then __Raise(5)
    If __qbMode = 0 Then
        Cls
        Exit Sub
    End If
    __PixFill(__qbPix, 0, __qbW * __qbH, __qbBack)
    __qbRow = 1
    __qbCol = 1
    __qbDirty = True
End Sub

' COLOR [f][, b]: -1 keeps a colour. On the console f 16-31 is f - 16. In
' a graphics mode both must lie in 0 to the colour count - 1 (error 5,
' checked before either changes); the foreground is also the default
' colour of the drawing statements.
Private Sub __QbScrColor(fore As Integer, back As Integer)
    Dim f As Integer = fore
    If __qbMode = 0 Then
        If f >= 16 AndAlso f <= 31 Then f = f - 16
        Color f, back
        Exit Sub
    End If
    f = __QbInk(fore, __qbFore)
    Dim b As Integer = __QbInk(back, __qbBack)
    __qbFore = f
    __qbBack = b
End Sub

' LOCATE [row][, col]: 0 (omitted) keeps the coordinate (CR-C5). In a
' graphics mode a given row or column outside the text grid raises error 5.
Private Sub __QbScrLocate(row As Integer, col As Integer)
    Dim r As Integer = row
    Dim c As Integer = col
    If __qbMode = 0 Then
        If r = 0 Then r = -1
        If c = 0 Then c = -1
        Locate r, c
        Exit Sub
    End If
    If r <> 0 AndAlso (r < 1 OrElse r > __qbRows) Then __Raise(5)
    If c <> 0 AndAlso (c < 1 OrElse c > __qbCols) Then __Raise(5)
    If r <> 0 Then __qbRow = r
    If c <> 0 Then __qbCol = c
End Sub

' PRINT text. On the console it is printed as it is. In a graphics mode
' each unit of s is a glyph at the text cursor; a line feed (10) starts the
' next line, a carriage return (13) goes to column 1 and a tab (9) moves on
' to the next multiple of 8 columns (Part 0 section 6.5).
Private Sub __QbPrint(s As String)
    If __qbMode = 0 Then
        Print s;
        Exit Sub
    End If
    Dim i As Integer, u As Integer
    For i = 0 To Len(s) - 1
        u = __PixGet(s, i)
        Select Case u
            Case 10
                __QbNewline()
            Case 13
                __qbCol = 1
            Case 9
                __QbPutChar(32)
                Do While (__qbCol - 1) Mod 8 <> 0
                    __QbPutChar(32)
                Loop
            Case Else
                __QbPutChar(u)
        End Select
    Next
End Sub

' PRINT's comma: spaces up to the next 14-column zone, or a new line when
' that zone starts beyond the last column (Part 0 section 6.5).
Private Sub __QbPrintZone()
    If __qbMode = 0 Then
        Print ,
        Exit Sub
    End If
    Dim nx As Integer = ((__qbCol - 1) \ 14 + 1) * 14 + 1
    If nx > __qbCols Then
        __QbNewline()
        Exit Sub
    End If
    Do While __qbCol < nx
        __QbPutChar(32)
    Loop
End Sub

' __QbNewline moves the text cursor to column 1 of the next row. Past the
' last row the screen scrolls up one cell row, in place (no new String),
' and the new last row is filled with the background.
Private Sub __QbNewline()
    __qbCol = 1
    __qbRow = __qbRow + 1
    If __qbRow <= __qbRows Then Exit Sub
    __qbRow = __qbRows
    Dim cell As Integer = __qbCellH * __qbW
    Dim keep As Integer = (__qbRows - 1) * cell
    Dim i As Integer
    For i = 0 To keep - 1
        __PixSet(__qbPix, i, __PixGet(__qbPix, i + cell))
    Next
    __PixFill(__qbPix, keep, cell, __qbBack)
    __qbDirty = True
End Sub

' __QbPutChar draws the unit u in the cell at the text cursor, in the
' foreground on the background, and moves the cursor one column on. A
' cursor past the last column (pending wrap) first moves to the next line.
' Row r of the cell shows glyph row r * 8 \ cell height (F.2).
Private Sub __QbPutChar(u As Integer)
    If __qbCol > __qbCols Then __QbNewline()
    If Len(__qbFont) = 0 Then __QbFontInit()
    Dim g As Integer = __QbGlyph(u) * 8
    Dim p As Integer = (__qbRow - 1) * __qbCellH * __qbW + (__qbCol - 1) * 8
    Dim r As Integer, k As Integer, bits As Integer, m As Integer
    For r = 0 To __qbCellH - 1
        bits = __PixGet(__qbFont, g + (r * 8) \ __qbCellH)
        m = 128
        For k = 0 To 7
            If (bits And m) <> 0 Then
                __PixSet(__qbPix, p + k, __qbFore)
            Else
                __PixSet(__qbPix, p + k, __qbBack)
            End If
            m = m \ 2
        Next
        p = p + __qbW
    Next
    __qbCol = __qbCol + 1
    __qbDirty = True
End Sub

' __QbGlyph is the glyph index of the unit u: 0-94 for 32-126, 95-114 for
' the units of __qbFontMap, 115 (the hollow box) for every other unit.
Private Function __QbGlyph(u As Integer) As Integer
    If u >= 32 AndAlso u <= 126 Then Return u - 32
    If u < 9472 OrElse u > 9632 Then Return 115
    Dim k As Integer
    For k = 0 To 19
        If __PixGet(__qbFontMap, k) = u Then Return 95 + k
    Next
    Return 115
End Function

' __QbFontInit decodes the font into __qbFont and __qbFontMap. The font is
' an original 8x8 bitmap font drawn for WasBas by hand; it is not copied
' from or derived from the IBM PC or VGA ROM fonts, a code page 437 font
' file or any other font. Each glyph is 16 hex digits: 8 rows from top to
' bottom, the bit &H80 the leftmost pixel. Letters use columns 1-5; box and
' block glyphs reach the cell edges so they join. Each line holds 4
' glyphs: the units 32-126, then the 20 units of m (code page 437 176-178,
' 179, 180, 191-197, 217-223 and 254), then the hollow box.
Private Sub __QbFontInit()
    Dim t As String = "00000000000000001010101010001000282800000000000028287C287C282800"
    t = t & "103C50381478100060640810204C0C0030485020544834001010200000000000"
    t = t & "0810202020100800201008080810200000105438541000000010107C10100000"
    t = t & "00000000001010200000007C0000000000000000000010000408081020204000"
    t = t & "38444C54644438001030501010107C003844041820407C007804043804047800"
    t = t & "081828487C0808007C4078040444380018204078444438007C04081010202000"
    t = t & "38444438444438003844443C0408300000001000001000000000100000101020"
    t = t & "000810201008000000007C007C00000000201008102000003844040810001000"
    t = t & "38445C545C403C00102844447C44440078444478444478003C40404040403C00"
    t = t & "70484444444870007C40407840407C007C404078404040003C40405C44443800"
    t = t & "4444447C4444440038101010101038001C080808084830004448506050484400"
    t = t & "4040404040407C00446C545444444400446464544C4C44003844444444443800"
    t = t & "7844447840404000384444445448340078444478504844003C40403804047800"
    t = t & "7C101010101010004444444444443800444444442828100044444454546C4400"
    t = t & "444428102844440044442810101010007C04081020407C003820202020203800"
    t = t & "402020100808040038080808080838001028440000000000000000000000007C"
    t = t & "2010000000000000000038043C443C00404078444444780000003C4040403C00"
    t = t & "04043C4444443C00000038447C403C00182078202020200000003C44443C0438"
    t = t & "4040784444444400100030101010380008001808080848304040485060504800"
    t = t & "3010101010103800000068545454540000007844444444000000384444443800"
    t = t & "000078444478404000003C44443C0404000058644040400000003C4038047800"
    t = t & "20207820202018000000444444443C0000004444282810000000445454542800"
    t = t & "000044281028440000004444443C043800007C0810207C000C10102010100C00"
    t = t & "1010101010101000601010081010600000000034480000008822882288228822"
    t = t & "AA55AA55AA55AA5577DD77DD77DD77DD1010101010101010101010F010101010"
    t = t & "000000F0101010101010101F00000000101010FF00000000000000FF10101010"
    t = t & "1010101F10101010000000FF00000000101010FF10101010101010F000000000"
    t = t & "0000001F10101010FFFFFFFFFFFFFFFF00000000FFFFFFFFF0F0F0F0F0F0F0F0"
    t = t & "0F0F0F0F0F0F0F0FFFFFFFFF0000000000003C3C3C3C0000007C444444447C00"
    Dim m As String = "25912592259325022524251025142534252C251C2500253C2518250C25882584258C2590258025A0"
    Dim n As Integer = Len(t) \ 2
    Dim i As Integer
    __qbFont = __PixNew(n)
    For i = 0 To n - 1
        __PixSet(__qbFont, i, __QbHex(t, 2 * i, 2))
    Next
    __qbFontMap = __PixNew(20)
    For i = 0 To 19
        __PixSet(__qbFontMap, i, __QbHex(m, 4 * i, 4))
    Next
End Sub

' __QbHex reads n upper-case hex digits of t from the 0-based index i.
Private Function __QbHex(t As String, i As Integer, n As Integer) As Integer
    Dim v As Integer = 0
    Dim k As Integer, u As Integer
    For k = 0 To n - 1
        u = __PixGet(t, i + k)
        If u > 57 Then u = u - 7
        v = v * 16 + u - 48
    Next
    Return v
End Function

' The export wb_qb_flush calls this once after the run, and WAIT calls it
' before each frame: it shows the frame when something changed since the
' last present. It has no loop and calls only __PixPresent, so it uses no
' fuel and never suspends.
Private Sub __QbFlush()
    If __qbDirty AndAlso __qbMode <> 0 Then
        __qbDirty = False
        __PixPresent(__qbPix, __qbW, __qbH, __qbPal)
    End If
End Sub
