' Silk Sky   /   a stitched cloth mesh, wind and two independent tweens
Screen 800,450
SetFPS 60
SynthPatch 1,"flute"
SynthPatch 2,"noise"
SynthFilter 2,"bandpass",650,2
SynthEnvelope 2,370,230,0.48,840
SynthEffect 1,"reverb",0.53
Dim sunrise As Integer=Halo(&HFFB44A)
Dim ember As Integer=Halo(&HFFCE63)
Dim silk As Integer=Ribbon()
Dim balloon As Integer=Envelope()
Dim fleet(6) As Sprite2D
Dim i As Integer
Dim t,dt,wind,breeze,delay As Double
Dim hand As Boolean
Dim hero As New Sprite2D(balloon,498,159)
hero.Zoom(1.38)
hero.Pivot(0.5,0.44)
For i=0 To 6
    fleet(i)=New Sprite2D(balloon)
    fleet(i).Frame=i Mod 2
    fleet(i).Zoom(0.22+0.07*(i Mod 4))
Next
breeze=1
wind=1
delay=2.6
Do
    dt=Min(0.05,DeltaTime())
    t+=dt
    wind+=(breeze-wind)*dt*2
    If KeyHit(KEY_SPACE) Then
        breeze=2.9-breeze
        SynthNote 2,50,680,0.5
        hero.Bump(0.19,0.75)
    End If
    delay-=dt
    If MouseHit(1) Then
        hand=True
        SynthNote 1,67+7*Int(MouseY()/155),400,0.28,MouseX()/400-1
        SynthNote 1,74,340,0.21,0,180
        hero.TweenTo(Max(108.0,Min(717.0,CDbl(MouseX()))),Max(101.0,Min(309.0,CDbl(MouseY()))),1.45,3)
        hero.TweenLook(1.55,1.55,Sin(t*2)*10,1.1,4)
        hero.Bump(0.26,0.61)
        delay=4.2
    End If
    If delay<=0 Then
        hand=False
        delay=3.4
        hero.TweenTo(448+Sin(t*1.52)*161,170+Sin(t*0.69)*39,3.3,1)
        hero.TweenLook(1.31+Cos(t)*0.25,1.31+Cos(t)*0.25,Sin(t*1.68)*6,3.3,1)
    End If
    hero.Update(dt)
    hero.Shear(Sin(t*1.6)*wind*0.026,0)
    hero.Warp(0,Sin(t*2.7)*wind*2,0)
    hero.Warp(1,Sin(t*2.7)*wind*2,0)
    Sky()
    For i=0 To 6
        Dim k As Double=i*144+42+t*(7+i)
        fleet(i).X=k-Int(k/985)*985-82
        fleet(i).Y=73+(i*59 Mod 145)+Sin(t*0.64+i*3)*11
        fleet(i).Rotate(Sin(t+i)*6)
        SetAlpha 0.62+(i Mod 4)*0.09
        fleet(i).Draw()
    Next
    SetAlpha 1
    Mountains()
    Tail()
    hero.Draw()
    Dim bx As Double=(hero.CornerX(2)+hero.CornerX(3))/2
    Dim by As Double=(hero.CornerY(2)+hero.CornerY(3))/2
    SetBlend 1
    DrawSprite ember,bx,by-25*hero.ScaleY,0,0.9+0.18*Cos(t*21)
    SetBlend 0
    For i=0 To 91
        Dim u As Double=i*191-t*(13+(i Mod 6)*9)
        Dim v As Double=324+95*Sin(3.43*i+0.32*t)
        SetAlpha CInt(56+37*Sin(i+2*t))/100
        Circle CInt(u-Int(u/802)*802),CInt(v),1+(i Mod 3)*0.45,&HFFE8A2
    Next
    SetAlpha 1
    Rect 18,18,161,53,&H1D2543
    Rect 18,18,4,53,&HFFB961
    TextSize 19
    DrawText 35,23,"SILK  SKY",&HFFF3C7
    TextSize 11
    If hand Then
        DrawText 35,49,"GUIDED FLIGHT",&HFFCE92
    Else
        DrawText 35,49,"WIND   " & CInt(breeze*12) & "  KT",&HFFCE92
    End If
    TextSize 12
    DrawText 21,424,"CLICK TO FLY    /    SPACE FOR GUSTS",&HFFE6C9
    Flip
Loop Until KeyHit(KEY_ESCAPE)

Sub Sky()
    Cls &H191C41
    Dim n As Integer
    For n=0 To 142
        Rect 0,n*2,800,2,MixCol(&H253063,&HFD8677,n/142)
    Next
    For n=0 To 90
        Rect 0,180+n,800,1,MixCol(&HAD667E,&HFFBF7C,n/90)
    Next
    SetBlend 1
    DrawSprite sunrise,224,184,0,13
    SetBlend 0
    Circle 224,184,63,&HFFE1A0
    Circle 224,184,59,&HFFF4C7
    For n=0 To 58
        Dim u As Double=91*n+t*(3+n Mod 6)
        Dim x As Double=u-Int(u/1100)*1100-150
        Dim y As Double=75+(n*79 Mod 181)
        SetAlpha 0.21
        Ellipse x,y,22+41*Abs(Sin(n)),3+n Mod 6,&HFFCEA5
        Ellipse x-18,y+4,38+n Mod 16,2,&HFFEFBD
    Next
    SetAlpha 1
End Sub

Sub Mountains()
    Dim layer,n,j,col As Integer
    For layer=0 To 3
        For n=0 To 400
            Dim q As Double=n*2+t*(4+layer*7)
            Dim a As Double=q*0.013+layer*4.2
            Dim high As Double=Abs(Sin(a)+0.4*Sin(2.1*a+2)+0.22*Cos(4.4*a)+0.09*Sin(9.7*a)+0.04*Cos(19*a))
            Dim y As Double=270+layer*52-high*(55-layer*9)
            Dim x As Double=n*2
            col=MixCol(&HBB6477,&H192445,layer/3)
            Rect x,y,2,450-y,col
            If layer=0 Then
                Rect x,y,2,Max(0.0,205-y+8*Sin(a*5)),&HFFD194
                Rect x,y,2,4,&HFFA77D
            End If
            If layer<3 Then
                SetAlpha 0.18
                Rect x,y+24,2,450-y,&HFFD08E
                SetAlpha 1
            ElseIf n Mod 3=0 Then
                Dim h As Double=21+15*Sin(n*73.2)
                For j=0 To 2
                    Triangle x-3-j,y-j*4+4,x+3+j,y-j*4+4,x,y-h-j*3,&H192445
                Next
            End If
        Next
    Next
End Sub

' Adjacent slices share their edge exactly, even under a strong gust.
Sub Tail()
    Dim n As Integer
    Dim endX As Double=(hero.CornerX(2)+hero.CornerX(3))/2
    Dim endY As Double=(hero.CornerY(2)+hero.CornerY(3))/2-7
    Dim ax,ay,bx,by,cx,cy,dx,dy As Double
    For n=0 To 23
        Dim d As Double=n/23
        Dim y As Double=endY+24*d+Sin(d*9-t*3)*26*d*wind+Cos(d*17-t*4.1)*9*d
        Dim x As Double=endX-d*(229+wind*39)
        Dim r As Double=4+15*Sin(d*2.5)
        Dim skew As Double=Sin(d*9-t*3)*r*0.44
        ax=x+skew
        ay=y-r
        dx=x-skew
        dy=y+r
        If n>0 Then DrawSpriteQuad silk,ax,ay,bx,by,cx,cy,dx,dy,23-n
        bx=ax
        by=ay
        cx=dx
        cy=dy
    Next
End Sub

Function Ribbon() As Integer
    Dim id As Integer=CreateImage(184,36)
    Dim x,y,c As Integer
    For x=0 To 183
        For y=0 To 35
            c=MixCol(&H84264D,&HE84249,0.5+0.45*Sin(x*0.083))
            If y=2 OrElse y=33 Then c=&HFFB254
            Dim d As Integer=Abs((x Mod 30)-15)+Abs(y-18)
            If d=10 OrElse d<4 Then c=&HFFF1A2
            If x>16-Abs(y-18) Then SetPixel id,x,y,c
        Next
    Next
    SetFrames id,8,36
    Return id
End Function

Function Envelope() As Integer
    Dim id As Integer=CreateImage(224,150)
    Dim f,x,y,c As Integer
    For f=0 To 1
        For y=0 To 149
            Dim r As Double=0
            If y>=4 AndAlso y<64 Then r=53*Sqr(1-((y-58)/54)*((y-58)/54))
            If y>=64 AndAlso y<118 Then r=52.7-42*((y-64)/54)^1.42
            For x=0 To 111
                Dim u As Double=x-55.5
                c=-1
                If Abs(u)<r Then
                    Dim band As Double=(u/r+1)*5.5
                    Dim part As Double=band-Int(band)
                    Dim light As Double=0.56-0.31*u/r+Sin(part*3.14159)*0.12
                    c=MixCol(&H702346,&HFF6546,light)
                    If f=1 Then c=MixCol(&H163559,&H15B8BC,light)
                    If CInt(Int(band)) Mod 2=0 Then c=MixCol(&HCA6956,&HFFF1BB,light)
                    Dim arc As Double=y-4*Sin(part*3.14159)
                    If Abs(arc-34)<2 OrElse Abs(arc-82)<2 Then c=&HFFBC58
                    If Abs(arc-83)<0.6 OrElse Abs(arc-33)<0.6 Then c=&H673449
                    If Abs(part-0.5)*15+Abs(y-56)<7 Then c=&HFFF2A5
                    If Abs(u)>r-1.6 OrElse part<0.042 Then c=MixCol(c,&H451C3B,0.46)
                    If y<10 OrElse y>112 Then c=&H692442
                End If
                If y>=116 AndAlso y<=137 AndAlso Abs(Abs(u)-(11-(y-116)*0.23))<1 Then c=&H371F33
                If y>=136 AndAlso y<147 AndAlso Abs(u)<9-(y-136)*0.17 Then
                    c=&H603442
                    If y=137 OrElse y=142 Then c=&HF9A644
                End If
                If c>=0 Then SetPixel id,x+112*f,y,c
            Next
        Next
    Next
    SetFrames id,112,150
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
