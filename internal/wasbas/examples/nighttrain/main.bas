' Night Train / MIDI format 1, two tempos and six tracks. Play A through K.
Screen 800,450
SetFPS 60
Dim song As Integer=LoadMidi("assets/night-train.mid")
Dim i,j,k,x,y,w,layer,roof,tint,lit,bar As Integer
Dim t,now,beat,glow,drift,progress As Double
Dim scale(7) As Integer
Dim held(7) As Boolean
scale(0)=62
scale(1)=65
scale(2)=67
scale(3)=69
scale(4)=72
scale(5)=74
scale(6)=77
scale(7)=79
MidiMessage 192,11
SynthEffect 1,"delay",0.31,300
SynthEffect 0,"reverb",0.24
LoopSound song,0.84
Do
    If KeyHit(KEY_SPACE) Then
        If SoundPlaying(song) Then StopSound song Else LoopSound song,0.84
    End If
    t+=Min(0.06,DeltaTime())
    now=SoundPosition(song)
    progress=now/Max(1.0,SoundDuration(song))
    beat=now/0.6
    If beat>=32 Then beat=32+(now-19.2)/0.545455
    bar=CInt(Int(beat/4))+1
    glow=SoundLevel(1)
    Cls &H080F28
    For i=0 To 73
        Rect 0,i*4,800,4,RGB(14+2*i,18+i,54+i)
    Next
    For i=0 To 89
        x=(i*167+90) Mod 800
        y=(i*i*31+17) Mod 147
        Circle x,y,0.6+0.4*Sin(i+2*t),&HFFDCDB
    Next
    For i=16 To 1 Step -1
        SetAlpha 0.035
        Circle 585,139,47+4*i+8*glow,&HFF9673
    Next
    SetAlpha 1
    Circle 585,139,46,&HFFF0B7
    Circle 572,126,42,&H664176
    For layer=0 To 2
        w=34+layer*22
        drift=(t*(12+layer*34))
        For i=0 To 26
            j=i+CInt(Int(drift/w))
            x=i*w-CInt(drift-Int(drift/w)*w)
            roof=209+layer*29-CInt(76*Sin(j*9.1+layer)^2)
            tint=&H47386A
            If layer=1 Then tint=&H242953
            If layer=2 Then tint=&H101730
            Rect x,roof,w-1,320-roof,tint
            Rect x+6,roof-7,w*0.52,10,tint
            If j Mod 3=1 Then
                Line x+12,roof-28,x+12,roof,tint
                Circle x+12,roof-28,1.5,&HFF7C87
            End If
            For k=0 To 13
                If (j*17+k*37) Mod 7>=3 Then
                    lit=&HFFB481
                    If (j+k) Mod 4=1 Then lit=&H9FEAE8
                    SetAlpha 0.36+glow*0.37
                    Rect x+5+(k Mod 3)*w/4,roof+10+(k \ 3)*13,w/7,4,lit
                End If
            Next
            SetAlpha 1
        Next
    Next
    Rect 0,297,800,153,&H080F21
    For i=0 To 2
        Rect 0,300+i*6,800,2,&H49577A
    Next
    For i=0 To 6
        x=(i*163+1100-CInt(t*334) Mod 1100) Mod 1100-80
        Rect x,120,5,199,&H10132C
        Rect x-31,120,36,4,&H10132C
        Rect x-28,124,23,3,&HFFC69F
        SetAlpha 0.13
        Triangle x-27,128,x-83,250,x+29,250,&HFFD4AA
        SetAlpha 1
    Next
    TextSize 28
    DrawText 32,26,"NIGHT TRAIN",&HFFF0DF
    TextSize 12
    DrawText 34,64,"MIDI   /   06 TRACKS   /   D MINOR",&HB7BCD9
    DrawText 619,35,"BAR  " & Str(bar) & "  /  16",&HFFEBBC
    If beat<32 Then DrawText 619,56,"100 BPM",&H86F8D1 Else DrawText 619,56,"110 BPM",&H86F8D1
    Rect 34,340,732,3,&H26314F
    Rect 34,340,732*progress,3,&HFFAA87
    For i=0 To 7
        x=34+i*92
        Dim down As Boolean=KeyDown(KEY_A+i) OrElse (MouseDown(1) AndAlso MouseY()>=355 AndAlso MouseX()>=x AndAlso MouseX()<x+88)
        If down AndAlso Not held(i) Then MidiMessage 144,scale(i),100
        If Not down AndAlso held(i) Then MidiMessage 128,scale(i)
        held(i)=down
        tint=&H202D46
        If down Then tint=&HC45F6C
        Rect x,358,87,42,tint
        If i=CInt(Int(beat*2)) Mod 8 Then Rect x,358,87,3,&H88F9DD
        TextSize 16
        DrawText x+38,371,Mid("ASDFGHJK",i+1,1),&HFFE2CF
    Next
    TextSize 12
    DrawText 34,418,"A - K   /   PLAY ALONG                 SPACE   /   STOP OR RESTART                 ESC   /   EXIT",&H94A8CC
    Flip
Loop Until KeyHit(KEY_ESCAPE)
FreeSound song
SynthStop
