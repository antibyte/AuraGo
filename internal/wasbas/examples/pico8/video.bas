' video.bas - drawing API, camera, clip, sprite transparency and palette state.
Import Hardware
Import Values
Import Raster
Import Glyphs

Function Pen(j As Integer) As Integer
    If Arg(j) < VNIL Then ram(&H5F25) = IntArg(j) And 255
    Return ram(&H5F25)
End Function

Public Function VideoCall(s As String) As Double
    Dim x As Integer = IntArg(0), y As Integer = IntArg(1), u As Integer = IntArg(2), v As Integer = IntArg(3)
    Dim c As Integer, j As Integer, addr As Integer, t As Integer, old As Integer
    Select Case s
        Case "cls"
            ClearScreen x
        Case "pset"
            Plot x,y,Pen(2)
        Case "pget"
            Return Texel(24576,x-camX,y-camY)
        Case "color"
            old = ram(&H5F25)
            ram(&H5F25) = IntArg(0,6) And 255
            Return old
        Case "cursor"
            ram(&H5F26) = x And 255
            ram(&H5F27) = y And 255
            c = Pen(2)
        Case "camera"
            WriteMem &H5F28,2,x
            WriteMem &H5F2A,2,y
        Case "clip"
            ram(&H5F20) = Min(128,Max(0,x))
            ram(&H5F21) = Min(128,Max(0,y))
            ram(&H5F22) = Min(128,Max(0,x+IntArg(2,128)))
            ram(&H5F23) = Min(128,Max(0,y+IntArg(3,128)))
        Case "print"
            If argc <= 2 Then Return PixelText(AsText(Arg(0)),ram(&H5F26),ram(&H5F27),Pen(1))
            Return PixelText(AsText(Arg(0)),y,u,Pen(3))
        Case "line"
            If argc >= 4 Then
                Segment x,y,u,v,Pen(4)
                lastX = u
                lastY = v
            Else
                If argc >= 2 Then Segment lastX,lastY,x,y,Pen(2)
                lastX = x
                lastY = y
            End If
        Case "rect","rectfill"
            Box x,y,u,v,Pen(4),s="rectfill"
        Case "circ","circfill"
            Ellipse x,y,IntArg(2,4),IntArg(2,4),Pen(3),s="circfill"
        Case "oval","ovalfill"
            Ellipse 0+(x+u)\2,(y+v)\2,Abs(u-x)\2,Abs(v-y)\2,Pen(4),s="ovalfill"
        Case "pal"
            If argc = 0 Or Arg(0) = VNIL Then
                ResetPalette
            ElseIf TableId(Arg(0)) > 0 Then
                j = fields(TableId(Arg(0)))
                Do While j <> 0
                    If fkey(j) < VNIL And fval(j) < VNIL Then ChangePal CInt(fkey(j)),CInt(fval(j)),y
                    j = fieldNext(j)
                Loop
            Else
                ChangePal x,y,u
            End If
        Case "palt"
            If argc < 2 Then
                If argc = 0 Then x = 32768
                For j = 0 To 15
                    c = 0
                    If (x And (32768 >> j)) <> 0 Then c = 16
                    ram(&H5F00+j) = (ram(&H5F00+j) And 15)+c
                Next
            Else
                addr = &H5F00+(x And 15)
                old = ram(addr)
                ram(addr) = old And 15
                If Truth(Arg(1)) Then ram(addr) += 16
                Return BoolVal((old And 16) <> 0)
            End If
        Case "fillp"
            WriteMem &H5F31,2,x
            ram(&H5F33) = 0
            If Num(0)-x >= 0.5 Then ram(&H5F33) = 1
        Case "sget"
            Return Texel(0,x,y)
        Case "sset"
            Ink 0,x,y,Pen(2)
        Case "spr"
            Dim w As Integer = Min(128,Max(0,CInt(Num(3,1)*8)))
            Dim h As Integer = Min(128,Max(0,CInt(Num(4,1)*8)))
            Blit 8*(x And 15),8*((x >> 4) And 15),w,h,y,u,w,h,Truth(Arg(5)),Truth(Arg(6))
        Case "sspr"
            Blit x,y,u,v,IntArg(4),IntArg(5),IntArg(6,u),IntArg(7,v),Truth(Arg(8)),Truth(Arg(9))
        Case "map","mapdraw"
            DrawMap x,y,u,v,IntArg(4,128),IntArg(5,32),IntArg(6)
        Case "mget","mset"
            addr = CellAddr(x,y)
            If addr < 0 Then Return 0
            If s = "mget" Then Return ram(addr)
            ram(addr) = u And 255
        Case "fget","fset"
            addr = 12288+(x And 255)
            t = 1 << (y And 7)
            If s = "fget" Then
                If argc < 2 Then Return ram(addr)
                Return BoolVal((ram(addr) And t)<>0)
            End If
            If argc = 2 Then
                ram(addr) = y And 255
            ElseIf Truth(Arg(2)) Then
                ram(addr) = ram(addr) Or t
            Else
                ram(addr) = ram(addr) And (255-t)
            End If
        Case "tline"
            TextureLine x,y,u,v
        Case Else
            Fault "Unknown API " & s
    End Select
    Return VNIL
End Function

Sub ChangePal(a As Integer,b As Integer,p As Integer)
    Dim addr As Integer = &H5F00+(a And 15)
    If p = 1 Then
        ram(addr+16) = b And 143
    Else
        ram(addr) = (ram(addr) And 16) Or (b And 15)
    End If
End Sub

Sub TextureLine(x As Integer,y As Integer,u As Integer,v As Integer)
    Dim mx As Double = Num(4), my As Double = Num(5), dx As Double = Num(6,0.125), dy As Double = Num(7)
    Dim j As Integer, total As Integer = Max(1,Max(Abs(u-x),Abs(v-y))), tile As Integer
    Dim tx As Integer, ty As Integer
    For j = 0 To total
        tx = CInt(Int(mx)) And 127
        ty = CInt(Int(my)) And 63
        tile = ram(CellAddr(tx,ty))
        If tile <> 0 Then
            tx = (tile And 15)*8+(CInt(Int((mx-Int(mx))*8)) And 7)
            ty = (tile >> 4)*8+(CInt(Int((my-Int(my))*8)) And 7)
            Plot x+CInt((u-x)*(j/CDbl(total))),y+CInt((v-y)*(j/CDbl(total))),Texel(0,tx,ty),True
        End If
        mx += dx
        my += dy
    Next
    budget -= total
End Sub
