' Koi Garden   /   paths, sheet animation, point masks and spring motion
Screen 800,450
SetFPS 60
Dim dropFX As Integer=Bfxr("drop")
SynthPatch 1,"mallet"
SynthEffect 1,"reverb",0.48
SynthEffect 1,"delay",0.22,215
Dim lake As New SpritePath(94,206)
lake.CurveTo(90,35,361,72,506,160)
lake.CurveTo(653,249,752,152,701,299)
lake.CurveTo(650,446,402,335,295,286)
lake.CurveTo(188,237,98,377,94,206)
Dim shoal(7) As Sprite2D
Dim phase(7), size(7) As Double
Dim fish As Integer = PaintKoi()
Dim ripple As Integer = Halo(&H168994)
Dim pearl As Integer = Halo(&HFDB960)
Dim i, j As Integer
Dim t, dt, rx, ry, feast, angle As Double
Dim selected As Integer = -1
For i=0 To 7
    shoal(i) = New Sprite2D(fish)
    phase(i) = lake.Length*(i+0.12)/8
    size(i) = 1.48 - (i Mod 4)*0.22
    shoal(i).Zoom(size(i))
    shoal(i).Play(0,7,10+i,True,True)
    shoal(i).Follow(lake,74,True,True,phase(i))
Next

Do
    dt = Min(0.05,DeltaTime())
    t += dt
    Cls &H041623
    For i=0 To 224
        Rect 0,i*2,800,2,MixCol(&H062738,&H020E22,i/224)
    Next
    SetBlend 1
    DrawSprite ripple,410,154,0,15
    DrawSprite ripple,144,337,0,8
    DrawSprite ripple,697,116,0,7
    For i=1 To 200
        Dim xx As Double = (i*251 Mod 830)-15+Sin(t+i*1.7)*12
        Dim yy As Double = (i*107 Mod 456)+Cos(t*0.8+i)*4
        SetAlpha 0.13+0.09*Sin(i+2*t)
        Line xx,yy,xx+9+7*Cos(i),yy-1,&H75E9DC
    Next
    SetAlpha 0.7
    For i=0 To 19
        DrawSprite pearl,400+375*Cos(13.71*i+t*0.05),220+198*Sin(3.21*i+t*0.08),0,0.82
    Next
    SetBlend 0
    SetAlpha 1
    If MouseHit(1) Then
        rx = MouseX()
        ry = MouseY()
        selected = -1
        For i=0 To 7
            If shoal(i).Contains(rx,ry) Then selected=i
        Next
        If selected>=0 Then
            SynthNote 1,65+selected*2,155,0.44,rx/400-1
            SynthNote 1,77+selected*2,120,0.22,rx/400-1,86
            shoal(selected).Bump(0.65,0.52)
        Else
            PlaySound dropFX,0.29,rx/400-1,0.8+ry/800
            feast=2.6
            For i=0 To 7
                angle=i*0.785398
                shoal(i).TweenTo(rx+Cos(angle)*95,ry+Sin(angle)*83,1.2+i*0.1,1)
                shoal(i).TweenLook(size(i),size(i),i*45-180,1.4,1)
            Next
        End If
    End If
    If feast>0 Then
        feast-=dt
        For j=0 To 2
            Dim radius As Double = 6+((2.6-feast)*57+j*48)
            SetAlpha Max(0.0,1.0-radius/225)
            Circle rx,ry,radius,&H8AF8E4,False
        Next
        SetAlpha 1
        For j=0 To 14
            Circle rx+Cos(j*5.7+t)*j,ry+Sin(j*5.7+t)*j,2,&HFFD280
        Next
        If feast<=0 Then
            For i=0 To 7
                shoal(i).TweenTo(lake.XAt(phase(i)),lake.YAt(phase(i)),1.6)
                shoal(i).TweenLook(size(i),size(i),lake.AngleAt(phase(i)),1.6)
            Next
            feast=-1.6
        End If
    ElseIf feast<0 Then
        feast+=dt
        If feast>=0 Then
            feast=0
            For i=0 To 7
                shoal(i).Follow(lake,74,True,True,phase(i))
            Next
        End If
    End If
    For i=0 To 7
        If feast=0 Then
            phase(i)+=dt*74
            If phase(i)>=lake.Length Then phase(i)-=lake.Length
        End If
        shoal(i).Update(dt)
        shoal(i).Warp(0,0,Sin(t*5+i)*4)
        shoal(i).Warp(3,0,Sin(t*5+i)*4)
        SetAlpha 0.38
        Ellipse shoal(i).X+4,shoal(i).Y+16,31*size(i),12*size(i),&H011528
        SetAlpha 0.96-(i Mod 3)*0.08
        shoal(i).Draw()
    Next
    SetAlpha 1
    For i=0 To 22
        Dim px As Double = 400+Cos(i*2.35+0.08)*404+Sin(i*13.8)*33
        Dim py As Double = 225+Sin(i*2.35+0.08)*226+Cos(i*17.4)*37
        Pad(px,py+Sin(t+i)*2,26+14*Cos(i*4.2),i)
    Next
    For i=0 To 74
        Dim fx As Double = (i*139 Mod 800)+Sin(t*0.7+i)*16
        Dim fy As Double = (i*187 Mod 450)+Cos(t+i)*6
        SetAlpha CInt(50+45*Sin(t*2+i))/100
        Circle CInt(fx),CInt(fy),1.3,&HFFF5C0
    Next
    SetAlpha 1
    Rect 18,17,220,43,&H051B27
    Rect 18,17,3,43,&HFFA674
    TextSize 16
    DrawText 32,22,"K O I   G A R D E N",&HFFF1D6
    TextSize 10
    DrawText 32,43,"CLICK WATER TO FEED   /   08",&H86DCD4
    Flip
Loop Until KeyHit(KEY_ESCAPE)

Sub Pad(x As Double,y As Double,r As Double,n As Integer)
    Ellipse x+2,y+6,r+3,r*0.77,&H021D27
    Ellipse x,y,r,r*0.75,&H246854
    Ellipse x,y-2,r-2,r*0.73,&H338465
    Dim j As Integer
    For j=0 To 9
        Dim a As Double = j*0.6283+n
        Line x,y,x+Cos(a)*r*0.93,y+Sin(a)*r*0.67,&H4B9D73
    Next
    Triangle x,y,x+r,y-8,x+r+1,y+2,&H082F33
    If n Mod 3=1 Then
        For j=0 To 11
            Dim b As Double = j*0.5236
            Dim u As Double = 16*Cos(b)
            Dim v As Double = 13*Sin(b)
            Triangle x+v*0.5,y-u*0.42,x+u*1.23,y+v*1.22,x-v*0.5,y+u*0.42,&HF27AAA
            Triangle x+v*0.29,y-u*0.26,x+u,y+v,x-v*0.29,y+u*0.26,&HFFD6D2
        Next
        Circle x,y,5,&HFFB13C
        Circle x-1,y-1,3,&HFFF3A1
    End If
End Sub

' The tail swings further than the head. Build eight poses into a single sheet.
Function PaintKoi() As Integer
    Dim id As Integer=CreateImage(896,54)
    Dim k,x,y,c As Integer
    For k=0 To 7
        For x=0 To 111
            Dim drift As Double=(k-3.5)*2.9*(1-x/111)*(1-x/111)
            Dim r As Double=0
            If x>=24 Then r=14*Sqr(Max(0.0,1.0-((x-67)/44)*((x-67)/44)))*(0.48+x/147)
            For y=0 To 53
                Dim v As Double=y-26.5-drift
                Dim d As Double=Abs(v)
                c=-1
                If x<36 AndAlso d<3+(34-x)*0.41 AndAlso d>(11-x)*0.91 Then c=&HFFB56F
                If x>=36 AndAlso x<=50 AndAlso d<17-(x-36)*0.59 Then c=&HFFDBA9
                If x>=63 AndAlso x<87 AndAlso d<23-Abs(x-69)*0.77 Then c=&HFFB178
                If c>=0 AndAlso (x+y) Mod 4=0 Then c=&HEF8354
                If d<r Then
                    c=&HFFF1D9
                    If Sin(x*0.23+v*0.14)+Cos(v*0.45-x*0.05)>0.34 OrElse x<43 Then c=&HFF5932
                    If (x-70)*(x-70)+v*v<31 OrElse (x-46)*(x-46)+(v+3)*(v+3)<16 Then c=&H302137
                    If x>88 AndAlso (x-97)*(x-97)+v*v<38 Then c=&HED341B
                    If d>r-2 Then c=MixCol(c,&H953326,0.38)
                    If d<r*0.62 AndAlso x Mod 5=0 AndAlso y Mod 3=0 Then c=MixCol(c,&HFFFFFF,0.43)
                    If (x-99)*(x-99)+(d-6)*(d-6)<5 Then c=&H17202D
                    If x=100 AndAlso Abs(d-6)<0.6 Then c=&HFFFFFF
                End If
                If c>=0 Then SetPixel id,k*112+x,y,c
            Next
        Next
    Next
    SetFrames id,112,54
    Return id
End Function

Function MixCol(c1 As Integer, c2 As Integer, t As Double) As Integer
    Dim s As Double = 1-t
    Return RGB(CInt((c1 \ 65536)*s + (c2 \ 65536)*t), CInt(((c1 \ 256) Mod 256)*s + ((c2 \ 256) Mod 256)*t), CInt((c1 Mod 256)*s + (c2 Mod 256)*t))
End Function

Function Halo(col As Integer) As Integer
    Dim id As Integer = CreateImage(64,64)
    Dim x, y As Integer
    For y = 0 To 63
        For x = 0 To 63
            Dim k As Double = 1 - Sqr((x-31.5)*(x-31.5)+(y-31.5)*(y-31.5))/32
            If k>0 Then SetPixel id,x,y,MixCol(0,col,k*k*k)
        Next
    Next
    Return id
End Function
