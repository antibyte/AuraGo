' qbscreen.bas: the QB graphics screen of the prelude (P4c Part F). This is the
' F2 stub: SCREEN 0 and 13, PSET, PRESET, POINT and the flush. F3 rewrites the
' file with every mode, LINE, CIRCLE, PAINT, DRAW, PALETTE and text. The parser
' turns the QB graphics statements into calls of these procedures
' (ast.QBCallStmt), the QB builtin Point calls __QbPoint, and the export
' wb_qb_flush calls __QbFlush once after the run. The framebuffer and the
' palette are Strings: one unit per pixel (a palette index) and three units
' (R, G, B, 0-255) per palette entry. The file is modern BASIC: every
' procedure is Private and uses only __Raise, the __Pix intrinsics and modern
' builtins.

Private __qbMode As Integer
Private __qbW As Integer
Private __qbH As Integer
Private __qbPix As String
Private __qbPal As String
Private __qbDirty As Boolean
Private __qbFore As Integer
Private __qbBack As Integer
Private __qbLastX As Integer
Private __qbLastY As Integer

' SCREEN m: 0 is the text console, 13 is 320 x 200 with 256 colours (the 16
' EGA colours first). Other modes raise error 5 until F3.
Private Sub __QbScreen(m As Integer)
    If m = 0 Then
        If __qbMode <> 0 Then
            __qbMode = 0
            __qbDirty = False
            __PixPresent("", 0, 0, "")
        End If
        Exit Sub
    End If
    If m <> 13 Then __Raise(5)
    __qbMode = 13
    __qbW = 320
    __qbH = 200
    If Len(__qbPix) = 64000 Then
        __PixFill(__qbPix, 0, 64000, 0)
    Else
        __qbPix = __PixNew(64000)
    End If
    __qbPal = __PixNew(768)
    Dim i As Integer, hi As Integer, g As Integer
    For i = 0 To 15
        hi = (i \ 8) * 85
        g = ((i \ 2) Mod 2) * 170 + hi
        If i = 6 Then g = 85
        __PixSet(__qbPal, 3 * i, ((i \ 4) Mod 2) * 170 + hi)
        __PixSet(__qbPal, 3 * i + 1, g)
        __PixSet(__qbPal, 3 * i + 2, (i Mod 2) * 170 + hi)
    Next
    __qbFore = 15
    __qbBack = 0
    __qbLastX = 160
    __qbLastY = 100
    __qbDirty = True
End Sub

' PSET and PRESET [STEP](x, y)[, c]: c = -1 is the foreground colour, or the
' background colour for PRESET (flags 2); flags 1 is STEP.
Private Sub __QbPSet(x As Single, y As Single, c As Integer, flags As Integer)
    If __qbMode = 0 Then __Raise(5)
    Dim px As Integer = CInt(x)
    Dim py As Integer = CInt(y)
    If (flags And 1) <> 0 Then
        px = px + __qbLastX
        py = py + __qbLastY
    End If
    Dim col As Integer = c
    If col = -1 Then
        If (flags And 2) <> 0 Then
            col = __qbBack
        Else
            col = __qbFore
        End If
    End If
    If col < 0 OrElse col > 255 Then __Raise(5)
    __qbLastX = px
    __qbLastY = py
    If px >= 0 AndAlso px < __qbW AndAlso py >= 0 AndAlso py < __qbH Then
        __PixSet(__qbPix, py * __qbW + px, col)
        __qbDirty = True
    End If
End Sub

' The statements below arrive with F3; the stub raises error 5.
Private Sub __QbLine(x1 As Single, y1 As Single, x2 As Single, y2 As Single, c As Integer, box As Integer, style As Integer, flags As Integer)
    __Raise(5)
End Sub

Private Sub __QbCircle(x As Single, y As Single, r As Single, c As Integer, startAngle As Single, endAngle As Single, aspect As Single, flags As Integer)
    __Raise(5)
End Sub

Private Sub __QbPaint(x As Single, y As Single, c As Integer, border As Integer, flags As Integer)
    __Raise(5)
End Sub

Private Sub __QbDraw(s As String)
    __Raise(5)
End Sub

Private Sub __QbPalette(attr As Integer, colour As Integer, flags As Integer)
    __Raise(5)
End Sub

' POINT(x, y): the palette index of the pixel, or -1 outside the screen.
Private Function __QbPoint(x As Single, y As Single) As Integer
    If __qbMode = 0 Then __Raise(5)
    Dim px As Integer = CInt(x)
    Dim py As Integer = CInt(y)
    If px < 0 OrElse px >= __qbW OrElse py < 0 OrElse py >= __qbH Then
        Return -1
    End If
    Return __PixGet(__qbPix, py * __qbW + px)
End Function

' The export wb_qb_flush calls this once after the run: it shows the frame
' when something changed since the last present. It has no loop and calls
' only __PixPresent, so it uses no fuel and never suspends.
Private Sub __QbFlush()
    If __qbDirty AndAlso __qbMode <> 0 Then
        __qbDirty = False
        __PixPresent(__qbPix, __qbW, __qbH, __qbPal)
    End If
End Sub
