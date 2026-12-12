' Copper Tide / Copper Bars by AuraGo. The playhead drives the sun and grid.
Screen 800,450
SetFPS 60
Dim song As Integer=LoadMod("assets/copper-bars.mod")
Dim t,bass,air,a,p,z,turn,xx,yy,oldX,oldY As Double
Dim i,j,row,ord,col,scene As Integer
Dim x,y As Double
Dim fx As Boolean
LoopSound song,0.86
Do
    t+=Min(0.07,DeltaTime())
    If KeyHit(KEY_SPACE) OrElse MouseHit(1) Then
        fx=Not fx
        If fx Then
            SynthEffect 0,"flanger",0.4,0.31
            SynthEffect 0,"delay",0.22,240
        Else
            SynthEffect 0,"flanger",0
            SynthEffect 0,"delay",0
        End If
    End If
    row=Max(0,ModRow(song))
    ord=Max(0,ModOrder(song))
    scene=ord Mod 3
    bass=SoundLevel(1)
    air=SoundLevel(3)
    turn=SoundPosition(song)*0.45
    Cls &H0C0925
    For i=0 To 75
        Rect 0,4*i,800,4,RGB(14+2*i+scene*12,9+CInt(i*0.51),46+i)
    Next
    For i=0 To 119
        x=400+Cos(i*7.7+t*0.16)*(48+(i*37 Mod 425))
        y=160+Sin(i*7.7+t*0.16)*(39+(i*91 Mod 217))
        Circle x,y,0.65+0.42*Cos(t*4+i),&HFFEFE1
    Next
    SetBlend 1
    For i=0 To 16
        Circle 400,190,103+i*4+10*bass,&H070302
    Next
    SetBlend 0
    For i=-96 To 96 Step 3
        p=Sqr(96*96-i*i)
        If i<8 OrElse i Mod 12<>0 Then Rect 400-p,183+i,2*p,3,RGB(255,154-i,90+CInt(i*0.31))
    Next
    For i=0 To 26
        x=i*31
        y=251-Abs(x-400)*0.24+25*Sin(i*2.7+turn)
        Triangle x-77,292,x,y,x+105,292,&H321747
        Triangle x-64,292,x,y,x+8,292,&H6E3067
        Triangle x-120,292,x+45,y+47,x+115,292,&H140E35
    Next
    Rect 0,286,800,164,&H0B0B28
    For i=-14 To 14
        Line 400+i*13,286,400+i*104,450,&H543469
    Next
    For i=0 To 12
        z=(i+turn*4-Int(turn*4))/13
        y=286+z*z*165
        Line 0,y,800,y,RGB(90+CInt(94*z),35,105)
    Next
    ' A rotating torus knot projected into screen space.
    SetBlend 1
    For j=0 To 3
        For i=0 To 128
            a=i*0.049087385+turn
            p=108+32*Cos(3*a+turn)+9*j+14*bass
            xx=400+p*Sin(2*a)
            yy=194+p*Cos(2*a)*(0.26+Sin(turn)*0.14)+39*Sin(3*a+turn)+j*3
            If i>0 Then Line oldX,oldY,xx,yy,RGB(44+35*j,203-j*31,170)
            oldX=xx
            oldY=yy
        Next
    Next
    SetBlend 0
    For i=0 To 10
        Rect 0,i*2,800,2,RGB(36+i*16,15+9*i,71+6*i)
        Rect 0,448-i*2,800,2,RGB(36+i*16,15+9*i,71+6*i)
    Next
    TextSize 26
    DrawText 30,35,"COPPER TIDE",&HFFEFBD
    TextSize 12
    DrawText 32,68,"AMIGA MOD    /    COPPER BARS",&HD79ECD
    DrawText 607,43,"ORDER  " & Str(ord) & "   ROW  " & Right("0" & Str(row),2),&H95FEF2
    For i=0 To 63
        col=&H45315C
        If i Mod 4=0 Then col=&H9673A7
        If i=row Then col=&HFFF0A1
        Rect 48+i*11,369,8,13,col
        If i=row Then Rect 48+i*11,350-air*18,8,18+air*18,&H72FBD2
    Next
    TextSize 13
    DrawText 48,400,"SPACE / CLICK     TOGGLE FLANGER + ECHO",&HFFDCA6
    If fx Then DrawText 383,400,"FX ON",&H80F9D8 Else DrawText 383,400,"DRY",&HC59CCE
    DrawText 652,400,"ESC   EXIT",&HC59CCE
    Flip
Loop Until KeyHit(KEY_ESCAPE)
FreeSound song
