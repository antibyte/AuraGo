' ula.bas - the video side of the Spectrum: bitmap and attribute cells drawn into a 320x240 image
Import Memory

Public Dim img As Integer

Dim pal(15) As Integer
Dim sbmp(6143) As Integer
Dim sattr(767) As Integer
Dim bshadow As Integer = -1
Dim flashcnt As Integer
Dim flashinv As Integer

' UlaInit creates the image and the 16-colour palette (normal D7h, bright FFh, black stays 0).
Public Sub UlaInit()
    Dim c As Integer, lv As Integer, i As Integer
    img = CreateImage(320, 240)
    For i = 0 To 15
        c = i And 7
        lv = 215
        If i >= 8 Then lv = 255
        If c = 0 Then lv = 0
        pal(i) = RGB(((c \ 2) And 1) * lv, ((c \ 4) And 1) * lv, (c And 1) * lv)
    Next
    UlaForce
End Sub

' UlaForce makes the next UlaRender repaint everything.
Public Sub UlaForce()
    Dim i As Integer
    For i = 0 To 767
        sattr(i) = -1
    Next
    bshadow = -1
End Sub

' PaintBorder fills the border ring of the image with the colour b.
Sub PaintBorder(b As Integer)
    Dim x As Integer, y As Integer
    Dim col As Integer = pal(b)
    For y = 0 To 239
        If y < 24 Or y >= 216 Then
            For x = 0 To 319
                SetPixel img, x, y, col
            Next
        Else
            For x = 0 To 31
                SetPixel img, x, y, col
                SetPixel img, 288 + x, y, col
            Next
        End If
    Next
End Sub

' DrawCell redraws the 8x8 cell (r, c) with the attribute key at and stores the bitmap shadow.
Sub DrawCell(r As Integer, c As Integer, at As Integer)
    Dim ink As Integer = at And 7
    Dim paper As Integer = (at \ 8) And 7
    Dim br As Integer = ((at \ 64) And 1) * 8
    Dim k As Integer, m As Integer, b As Integer, t As Integer
    Dim ad As Integer, px As Integer, py As Integer
    If at >= 256 Then
        t = ink
        ink = paper
        paper = t
    End If
    ink = pal(ink + br)
    paper = pal(paper + br)
    For k = 0 To 7
        ad = 16384 + (r \ 8) * 2048 + k * 256 + (r And 7) * 32 + c
        b = mem(ad)
        sbmp((r * 32 + c) * 8 + k) = b
        px = 32 + c * 8
        py = 24 + r * 8 + k
        m = 128
        Do While m > 0
            If (b And m) <> 0 Then SetPixel img, px, py, ink Else SetPixel img, px, py, paper
            px += 1
            m = m \ 2
        Loop
    Next
End Sub

' UlaTick advances the FLASH phase; call it once per machine frame.
Public Sub UlaTick()
    flashcnt += 1
    If flashcnt >= 16 Then
        flashcnt = 0
        flashinv = 1 - flashinv
    End If
End Sub

' UlaRender updates the image from video memory: only changed cells and a changed border.
Public Sub UlaRender()
    Dim r As Integer, c As Integer, k As Integer, cell As Integer
    Dim at As Integer, key As Integer, dirty As Integer, cbase As Integer
    If border <> bshadow Then
        PaintBorder border
        bshadow = border
    End If
    For r = 0 To 23
        For c = 0 To 31
            cell = r * 32 + c
            at = mem(22528 + cell)
            key = at
            If (at And 128) <> 0 And flashinv <> 0 Then key = at Or 256
            dirty = 0
            If key <> sattr(cell) Then dirty = 1
            cbase = 16384 + (r \ 8) * 2048 + (r And 7) * 32 + c
            For k = 0 To 7
                If mem(cbase + k * 256) <> sbmp(cell * 8 + k) Then dirty = 1
            Next
            If dirty <> 0 Then
                DrawCell r, c, key
                sattr(cell) = key
            End If
        Next
    Next
End Sub
