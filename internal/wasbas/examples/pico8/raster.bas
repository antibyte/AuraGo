' raster.bas - integer rasterizer using the packed PICO framebuffer.
Import Hardware
Import Values

Public Sub Plot(x As Integer,y As Integer,c As Integer,Optional sprite As Boolean = False)
    x -= camX
    y -= camY
    If x < ram(&H5F20) Or x >= ram(&H5F22) Or y < ram(&H5F21) Or y >= ram(&H5F23) Then Return
    If sprite Then
        If (ram(&H5F00+(c And 15)) And 16) <> 0 Then Return
    ElseIf ram(&H5F31)+ram(&H5F32) <> 0 Then
        Dim pattern As Integer = ram(&H5F31)+ram(&H5F32)*256
        If (pattern And (32768 >> ((x And 3)+4*(y And 3)))) <> 0 Then
            If ram(&H5F33) <> 0 Then Return
            c = c >> 4
        End If
    End If
    Ink 24576,x,y,ram(&H5F00+(c And 15))
End Sub

Public Sub ClearScreen(c As Integer)
    Dim j As Integer, v As Integer = (c And 15)*17
    For j = 24576 To 32767
        ram(j) = v
    Next
    ram(&H5F26) = 0
    ram(&H5F27) = 0
    budget -= 512
End Sub

Public Sub Span(x0 As Integer,x1 As Integer,y As Integer,c As Integer)
    Dim x As Integer, addr As Integer, shade As Integer
    If y-camY<ram(&H5F21) Or y-camY>=ram(&H5F23) Then Return
    x0 = Max(x0,camX+ram(&H5F20))
    x1 = Min(x1,camX+ram(&H5F22)-1)
    If x0>x1 Then Return
    budget -= 1+(x1-x0)\8
    If ram(&H5F31)+ram(&H5F32)<>0 Then
        For x = x0 To x1
            Plot x,y,c
        Next
        Return
    End If
    shade = ram(&H5F00+(c And 15)) And 15
    x0 -= camX
    x1 -= camX
    y -= camY
    If (x0 And 1)=1 Then
        Ink 24576,x0,y,shade
        x0 += 1
    End If
    If (x1 And 1)=0 Then Ink 24576,x1,y,shade
    addr = 24576+64*y
    For x = addr+(x0 >> 1) To addr+((x1-1) >> 1)
        ram(x) = shade*17
    Next
End Sub

Public Sub Segment(x As Integer,y As Integer,x1 As Integer,y1 As Integer,c As Integer)
    Dim dx As Integer = Abs(x1-x), dy As Integer = -Abs(y1-y)
    Dim sx As Integer = 1, sy As Integer = 1, d As Integer = dx+dy, e As Integer
    If x>x1 Then sx = -1
    If y>y1 Then sy = -1
    budget -= (dx-dy)\8
    Do
        Plot x,y,c
        If x=x1 And y=y1 Then Exit Do
        e = 2*d
        If e>=dy Then
            d += dy
            x += sx
        End If
        If e<=dx Then
            d += dx
            y += sy
        End If
    Loop
End Sub

Public Sub Box(x As Integer,y As Integer,u As Integer,v As Integer,c As Integer,solid As Boolean)
    Dim i As Integer
    For i = Max(camY,Min(y,v)) To Min(camY+127,Max(y,v))
        If solid Or i=y Or i=v Then
            Span Min(x,u),Max(x,u),i,c
        Else
            Plot x,i,c
            Plot u,i,c
        End If
    Next
End Sub

Public Sub Ellipse(x As Integer,y As Integer,rx As Integer,ry As Integer,c As Integer,solid As Boolean)
    Dim j As Integer, w As Integer, lastW As Integer = -1
    If rx < 0 Or ry < 0 Then Return
    If ry = 0 Then
        Span x-rx,x+rx,y,c
        Return
    End If
    For j = Max(-ry,camY-y) To Min(ry,camY+127-y)
        w = CInt(Int(0.5+rx*Sqr(Max(0.0,1.0-(j/CDbl(ry))^2))))
        If solid Then
            Span x-w,x+w,y+j,c
        Else
            Plot x-w,y+j,c
            Plot x+w,y+j,c
            If lastW >= 0 And Abs(lastW-w)>1 Then
                Dim row As Integer = y+j
                If w > lastW Then row -= 1
                Span x-Max(w,lastW)+1,x-Min(w,lastW)-1,row,c
                Span x+Min(w,lastW)+1,x+Max(w,lastW)-1,row,c
            End If
        End If
        lastW = w
    Next
End Sub

Public Sub Blit(sx As Integer,sy As Integer,sw As Integer,sh As Integer,x As Integer,y As Integer,w As Integer,h As Integer,fx As Boolean,fy As Boolean)
    Dim i As Integer,j As Integer,u As Integer,v As Integer
    If w < 0 Then
        w = -w
        x -= w
        fx = Not fx
    End If
    If h < 0 Then
        h = -h
        y -= h
        fy = Not fy
    End If
    If w = 0 Or h = 0 Then Return
    For j = Max(0,camY-y) To Min(h-1,camY+127-y)
        v = j*sh\h
        If fy Then v = sh-1-v
        For i = Max(0,camX-x) To Min(w-1,camX+127-x)
            u = i*sw\w
            If fx Then u = sw-1-u
            Plot x+i,y+j,Texel(0,sx+u,sy+v),True
        Next
        budget -= 4
    Next
End Sub

Public Sub DrawMap(mx As Integer,my As Integer,x As Integer,y As Integer,w As Integer,h As Integer,mask As Integer)
    Dim i As Integer,j As Integer,t As Integer,a As Integer
    For j = Max(0,(camY-y)\8) To Min(h-1,(camY+127-y)\8)
        For i = Max(0,(camX-x)\8) To Min(w-1,(camX+127-x)\8)
            a = CellAddr(mx+i,my+j)
            If a >= 0 Then
                t = ram(a)
                If t <> 0 And (mask = 0 Or (ram(12288+t) And mask) <> 0) Then
                    Blit 8*(t And 15),(t >> 4)*8,8,8,x+8*i,y+8*j,8,8,False,False
                End If
            End If
        Next
    Next
End Sub
