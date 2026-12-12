' Velvet Keys / Eight live keys with a four-part sequencer and effect sends.
' Click a key or press A S D F G H J K. Space starts or stops the groove.
Screen 800,450
SetFPS 60
Dim names(3) As String
names(0)="epiano"
names(1)="glass"
names(2)="strings"
names(3)="lead"
Dim scale(7),roots(3),i,j,x,mode,beat,slot As Integer
Dim held(7),groove,wet As Boolean
Dim flash(7),t,dt,clock,bass,air,a,b,h,glow As Double
scale(0)=60
scale(1)=62
scale(2)=63
scale(3)=67
scale(4)=70
scale(5)=72
scale(6)=74
scale(7)=75
roots(0)=48
roots(1)=44
roots(2)=51
roots(3)=46
groove=True
wet=True
SynthPatch 1,names(0)
SynthEnvelope 1,4,430,0.38,470
SynthEffect 1,"chorus",0.27,0.72
SynthEffect 1,"delay",0.35,375
SynthEffect 0,"reverb",0.22
SynthPatch 2,"bass"
SynthFilter 2,"lowpass",740,3
SynthPatch 3,"kick"
SynthPatch 4,"hat"
SynthPatch 5,"pluck"
SynthEffect 5,"autopan",0.68,0.23
SynthEffect 5,"delay",0.3,375
SynthPatch 6,"snare"
SynthPatch 7,"pad"
SynthEffect 7,"phaser",0.32
Do
    dt=Min(0.06,DeltaTime())
    t+=dt
    Dim tap As Boolean=MouseHit(1)
    If KeyHit(KEY_SPACE) OrElse (tap AndAlso MouseY()<60) Then groove=Not groove
    If KeyHit(KEY_E) OrElse (tap AndAlso MouseY()>=60 AndAlso MouseY()<230) Then
        wet=Not wet
        If wet Then SynthEffect 1,"delay",0.35,375 Else SynthEffect 1,"delay",0
    End If
    For i=0 To 3
        If KeyHit(KEY_1+i) OrElse (tap AndAlso MouseY()>=230 AndAlso MouseY()<282 AndAlso Abs(MouseX()-130-i*180)<88) Then
            mode=i
            SynthPatch 1,names(i)
            SynthNote 1,scale(3),280,0.6
        End If
    Next
    If groove Then
        clock-=dt
        If clock<=0 Then
            clock+=0.125
            slot=beat Mod 16
            Dim root As Integer=roots((beat \ 16) Mod 4)
            If slot Mod 4=0 Then SynthNote 3,35,230,0.78
            If slot Mod 8=4 Then SynthNote 6,52,170,0.36,-0.16
            If slot Mod 2=0 Then SynthNote 4,87,55,0.33,0.41
            If slot Mod 4=2 OrElse slot=0 Then SynthNote 2,root,178,0.5
            If slot=0 Then
                SynthNote 7,root+7,1550,0.31,-0.32
                SynthNote 7,root+12,1550,0.35,0.32
            End If
            If slot Mod 4<>3 Then
                j=(slot*3+beat \ 16) Mod 8
                SynthNote 5,scale(j),130,0.29
                flash(j)=0.42
            End If
            beat=(beat+1) Mod 64
        End If
    End If
    bass=SoundLevel(1)
    air=SoundLevel(3)
    Cls &H0C1024
    TextSize 24
    DrawText 38,17,"VELVET  KEYS",&HFFEED0
    TextSize 13
    DrawText 279,26,"01   /   POLYPHONIC SYNTH",&H7496BA
    If groove Then DrawText 607,25,"SPACE   II  GROOVE",&H76FBD7 Else DrawText 607,25,"SPACE   >   START",&HFFA280
    For i=0 To 15
        Rect 41+i*45,59,40,4,&H2A3656
        If i=slot Then Rect 41+i*45,59,40,4,&HFFCE85
    Next
    SetBlend 1
    For j=0 To 17
        For x=40 To 754 Step 6
            a=(x-40)*0.00873
            b=Sin(a*2.7+t*2+j*0.17)+0.4*Sin(7*a-3*t+j*0.32)
            h=Sin(a*0.5)*(16+18*bass+10*air)
            Line x,111+j*3.3+h*b,x+6,111+j*3.3+h*(Sin((a+0.0524)*2.7+t*2+j*0.17)+0.4*Sin(7*(a+0.0524)-3*t+j*0.32)),RGB(32+j*4,120-j*5,135)
        Next
    Next
    SetBlend 0
    TextSize 12
    If wet Then DrawText 40,205,"E   /   TAPE ECHO   ON",&H72FBDD Else DrawText 40,205,"E   /   TAPE ECHO   OFF",&H8C9BBB
    DrawText 575,205,"120 BPM    /    C MINOR",&H9CB1D1
    For i=0 To 3
        x=40+180*i
        Rect x,232,174,37,&H202B49
        If mode=i Then Rect x,232,174,37,&H6540AC
        TextSize 15
        DrawText x+22,242,Str(i+1) & "  " & UCase(names(i)),&HFFFFFF
    Next
    For i=0 To 7
        x=40+90*i
        Dim down As Boolean=KeyDown(KEY_A+i) OrElse (MouseDown(1) AndAlso MouseY()>=284 AndAlso MouseY()<406 AndAlso MouseX()>=x AndAlso MouseX()<x+86)
        If down AndAlso Not held(i) Then SynthNote 1,scale(i),0,0.77,(i-3.5)/6
        If Not down AndAlso held(i) Then SynthStop 1,scale(i)
        held(i)=down
        flash(i)=Max(0.0,flash(i)-dt*2.4)
        If down Then flash(i)=1
        glow=flash(i)
        Rect x,284,85,120,&H7585A9
        Rect x,284,85,112,RGB(CInt(222-129*glow),CInt(231+20*glow),245)
        Rect x+6,289,73,4,&HFFFFFF
        TextSize 20
        DrawText x+35,357,Mid("ASDFGHJK",i+1,1),&H22213B
    Next
    TextSize 11
    DrawText 40,422,"HOLD KEYS FOR CHORDS     /     1 - 4 CHANGE VOICE     /     ESC EXIT",&H94A8CC
    Flip
Loop Until KeyHit(KEY_ESCAPE)
SynthStop
