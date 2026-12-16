' video.bas - a frame-based VIC-II. Text, bitmap, multicolor and eight sprites.
Import Board

Public Dim canvas As Integer, pal(15) As Integer
Dim cells(999) As Integer, pattern(7999) As Integer
Dim fore(63999) As Integer, sprites(63999) As Integer
Dim baseAdr As Integer, screenAdr As Integer, chars As Integer, bits As Integer
Dim videoMode As Integer, lastMode As Integer = -1
Dim colors(3) As Integer, lastBg(3) As Integer
Dim lastSprites As Integer

Public Sub InitVideo()
    canvas = CreateImage(320,200)
    pal(0) = &H000000
    pal(1) = &HFFFFFF
    pal(2) = &H883932
    pal(3) = &H75CEC8
    pal(4) = &H8E3C97
    pal(5) = &H56AC4D
    pal(6) = &H3E32A2
    pal(7) = &HEEF279
    pal(8) = &H905F25
    pal(9) = &H574200
    pal(10) = &HC66D63
    pal(11) = &H404040
    pal(12) = &H777777
    pal(13) = &HA7EE9F
    pal(14) = &H8378DE
    pal(15) = &HBBBBBB
End Sub

Function VideoByte(ad As Integer) As Integer
    If (ad And &H7000) = &H1000 Then Return glyph(ad And 4095)
    Return ram(ad)
End Function

Sub PaintCell(i As Integer, code As Integer, col As Integer)
    Dim px As Integer = (i Mod 40) * 8
    Dim py As Integer = (i \ 40) * 8
    Dim x As Integer, y As Integer, b As Integer, v As Integer
    Dim multi As Integer = 0
    colors(0) = vic(33) And 15
    colors(1) = col
    If (videoMode And 32) <> 0 Then
        If (videoMode And 16) <> 0 Then
            multi = 1
            colors(1) = code \ 16
            colors(2) = code And 15
            colors(3) = col
        Else
            colors(0) = code And 15
            colors(1) = code \ 16
        End If
    ElseIf (videoMode And 64) <> 0 Then
        colors(0) = vic(33 + code \ 64) And 15
    ElseIf (videoMode And 16) <> 0 And col >= 8 Then
        multi = 1
        colors(1) = vic(34) And 15
        colors(2) = vic(35) And 15
        colors(3) = col And 7
    End If
    For y = py To py + 7
        b = pattern(i * 8 + y - py)
        For x = px + 7 To px Step -1
            If multi = 1 Then
                v = b And 3
                If (x And 1) = 0 Then b = b \ 4
            Else
                v = b And 1
                b = b \ 2
            End If
            fore(y * 320 + x) = v
            SetPixel canvas, x, y, pal(colors(v))
        Next
    Next
End Sub

Sub Background()
    Dim i As Integer, k As Integer, code As Integer, col As Integer
    Dim dirty As Integer, force As Integer, b As Integer, src As Integer
    If lastMode <> videoMode Then force = 1
    lastMode = videoMode
    For k = 0 To 3
        If lastBg(k) <> vic(33 + k) Then force = 1
        lastBg(k) = vic(33 + k)
    Next
    For i = 0 To 999
        code = VideoByte(screenAdr + i)
        col = inkram(i)
        src = chars + code * 8
        If (videoMode And 64) <> 0 Then src = chars + (code And 63) * 8
        If (videoMode And 32) <> 0 Then src = bits + i * 8
        dirty = force
        If cells(i) <> code + 256 * col Then dirty = 1
        For k = 0 To 7
            b = VideoByte(src + k)
            If pattern(i * 8 + k) <> b Then
                dirty = 1
                pattern(i * 8 + k) = b
            End If
        Next
        If dirty <> 0 Then
            PaintCell i, code, col
            cells(i) = code + 256 * col
        End If
    Next
End Sub

Sub SpritePixel(x As Integer, y As Integer, col As Integer, mask As Integer)
    If x < 0 Or x >= 320 Or y < 0 Or y >= 200 Then Return
    Dim i As Integer = y * 320 + x
    If sprites(i) <> 0 Then
        vic(30) = vic(30) Or mask Or sprites(i)
        vic(25) = vic(25) Or 4
    End If
    sprites(i) = sprites(i) Or mask
    If fore(i) <> 0 Then
        vic(31) = vic(31) Or mask
        vic(25) = vic(25) Or 2
        If (vic(27) And mask) <> 0 Then Return
    End If
    SetPixel canvas, x, y, pal(col And 15)
    cells((y \ 8) * 40 + (x \ 8)) = -1
End Sub

Sub PaintSprite(n As Integer, mask As Integer)
    Dim addr As Integer = baseAdr + VideoByte(screenAdr + 1016 + n) * 64
    Dim px As Integer = vic(n*2) - 24
    Dim py As Integer = vic(n*2 + 1) - 50
    Dim sx As Integer = 1, sy As Integer = 1
    Dim j As Integer, b As Integer, k As Integer, w As Integer, v As Integer
    Dim x As Integer, y As Integer, dx As Integer, dy As Integer, col As Integer
    If (vic(16) And mask) <> 0 Then px += 256
    If (vic(29) And mask) <> 0 Then sx = 2
    If (vic(23) And mask) <> 0 Then sy = 2
    w = 1
    If (vic(28) And mask) <> 0 Then w = 2
    For j = 0 To 62
        b = VideoByte(addr + j)
        y = py + (j \ 3) * sy
        For k = 8 - w To 0 Step -w
            v = b And 1
            If w = 2 Then v = b And 3
            b = b \ (2 * w)
            If v > 0 Then
                col = vic(39 + n)
                If w = 2 And v = 1 Then col = vic(37)
                If w = 2 And v = 3 Then col = vic(38)
                x = px + ((j Mod 3) * 8 + k) * sx
                For dy = 0 To sy - 1
                    For dx = 0 To sx * w - 1
                        SpritePixel x + dx, y + dy, col, mask
                    Next
                Next
            End If
        Next
    Next
End Sub

Public Sub ShowVideo()
    Dim i As Integer, mask As Integer
    baseAdr = (3 - (cia(16) And 3)) * 16384
    screenAdr = baseAdr + (vic(24) \ 16) * 1024
    chars = baseAdr + (vic(24) And 14) * 1024
    bits = baseAdr + (vic(24) And 8) * 1024
    videoMode = (vic(17) And 96) Or (vic(22) And 16)
    Cls pal(vic(32) And 15)
    If (vic(17) And 16) = 0 Then Return
    Background
    If lastSprites <> 0 Then
        For i = 0 To 63999
            sprites(i) = 0
        Next
    End If
    lastSprites = vic(21)
    mask = 128
    For i = 7 To 0 Step -1
        If (vic(21) And mask) <> 0 Then PaintSprite i, mask
        mask = mask \ 2
    Next
    DrawSprite canvas, 384, 240, 0, 2
End Sub
