' Arcade FX / An imported Bfxr patch plus eleven reusable game sounds.
Screen 800,450
SetFPS 60
Dim labels(11) As String
Dim pad(11),palette(3),x,y,i,j,pick,chosen,col As Integer
Dim fire(11),dt,age,ratio,t,level As Double
Dim echo As Boolean
labels(0)="coin"
labels(1)="jump"
labels(2)="powerup"
labels(3)="spark"
labels(4)="laser"
labels(5)="boom"
labels(6)="hurt"
labels(7)="warp"
labels(8)="select"
labels(9)="bounce"
labels(10)="drop"
labels(11)="comet"
palette(0)=&HFFE191
palette(1)=&HFC8879
palette(2)=&H73F5C2
palette(3)=&HB1A4FF
For i=0 To 10
    pad(i)=Bfxr(labels(i))
Next
pad(11)=LoadBfxr("assets/comet.bfxr")
chosen=11
age=3
ratio=1
Do
    dt=Min(0.06,DeltaTime())
    t+=dt
    age+=dt
    pick=-1
    Dim tap As Boolean=MouseHit(1)
    If KeyHit(KEY_SPACE) OrElse (tap AndAlso MouseY()<68) Then
        echo=Not echo
        If echo Then SynthEffect 0,"delay",0.48,175 Else SynthEffect 0,"delay",0
    End If
    For i=0 To 11
        x=32+125*(i Mod 4)
        y=97+99*(i \ 4)
        If KeyHit(KEY_1+i) Then
            pick=i
            ratio=1
        End If
        If tap AndAlso MouseX()>=x AndAlso MouseX()<x+115 AndAlso MouseY()>=y AndAlso MouseY()<y+89 Then
            pick=i
            ratio=0.56+(MouseX()-x)/92
        End If
        fire(i)=Max(0.0,fire(i)-dt*2.7)
    Next
    If pick>=0 Then
        chosen=pick
        fire(pick)=1
        age=0
        PlaySound pad(pick),0.72,(pick Mod 4-1.5)/4,ratio
    End If
    Cls &H0B101B
    TextSize 24
    DrawText 32,26,"ARCADE FX",&HFFF1D8
    TextSize 12
    DrawText 223,37,"BFXR   /   12 VOICES",&H80A4C0
    Rect 608,21,153,39,&H1B2F44
    If echo Then DrawText 630,35,"SPACE   FX ON",&H5FFBD1 Else DrawText 630,35,"SPACE   DRY",&H9CABC1
    Line 32,73,765,73,&H33445B
    For i=0 To 11
        x=32+125*(i Mod 4)
        y=97+99*(i \ 4)
        col=palette(i Mod 4)
        Rect x,y+4,115,89,&H040610
        Rect x,y,115,89,&H1A2334
        SetAlpha 0.08+0.76*fire(i)
        Rect x,y,115,89,col
        SetAlpha 1
        Rect x,y,115,3,col
        If chosen=i Then Rect x,y,115,89,col,False
        TextSize 13
        DrawText x+10,y+11,Mid("1234567890-=",i+1,1),col
        For j=0 To 13
            Dim h As Double=2+Abs(Sin(j*(i+5)*0.43))*(8+10*fire(i))
            Rect x+33+j*5,y+31-h,3,2*h,col
        Next
        TextSize 15
        DrawText x+12,y+59,UCase(labels(i)),&HFFFFFF
    Next
    col=palette(chosen Mod 4)
    Rect 550,97,212,287,&H111D2D
    level=SoundLevel(0)
    For i=0 To 71
        Dim a As Double=i*0.087266+t*0.34
        Dim r As Double=49+6*Sin(6*a+t*3)+level*82
        Dim outer As Double=r+6+24*fire(chosen)*Abs(Cos(a*11+t))
        Line CInt(656+Cos(a)*r),CInt(191+Sin(a)*r),CInt(656+Cos(a)*outer),CInt(191+Sin(a)*outer),col
    Next
    TextSize 20
    DrawText 643,181,Right("0" & Str(chosen+1),2),col
    TextSize 16
    DrawText 570,282,UCase(labels(chosen)),&HFFFFFF
    TextSize 12
    If chosen=11 Then DrawText 570,312,"FILE   COMET.BFXR",col Else DrawText 570,312,"BUILT-IN PRESET",col
    DrawText 570,335,"PITCH   " & Str(CInt(ratio*100)) & " %",&HA4BBD8
    Rect 570,363,170,4,&H2E405A
    Rect 570,363,170*Max(0.0,1-age*ratio/Max(0.01,SoundDuration(pad(chosen)))),4,col
    TextSize 12
    DrawText 32,410,"1 - 0  -  =    /    TRIGGER      CLICK LEFT OR RIGHT ON A PAD TO SHIFT PITCH      ESC EXIT",&H94A9C6
    Flip
Loop Until KeyHit(KEY_ESCAPE)
For i=0 To 11
    FreeSound pad(i)
Next
