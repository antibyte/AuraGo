' Voice Link / A bilingual orbital radio play with captions and browser speech.
' Click a transmission or press Space. V cycles local voices. L changes language.
Screen 800,450
SetFPS 60
Dim german(3),english(3),role(3) As String
Dim i,j,lineNo,index,chosen,col,x,y As Integer
Dim t,dt,a,r,px,py,age,voicePitch,voiceRate As Double
Dim germanMode,active As Boolean
Dim caption,voiceName,language As String
germanMode=True
role(0)="CAPCOM"
role(1)="PILOT"
role(2)="COMPUTER"
role(3)="PILOT"
german(0)="Orion, hier ist Berlin. Könnt ihr uns hören?"
german(1)="Laut und deutlich. Wir sehen die Ringe."
german(2)="Kurs bestätigt. Eintritt in die Umlaufbahn."
german(3)="Was für ein Anblick! Ich schicke euch ein Bild."
english(0)="Orion, this is Berlin. Can you hear us?"
english(1)="Loud and clear. The rings are in sight."
english(2)="Course confirmed. Entering orbit."
english(3)="What a view! Sending you a picture."
SynthPatch 1,"glass"
SynthEffect 1,"delay",0.31,180
SynthPatch 2,"pad"
SynthEffect 2,"reverb",0.52
age=20
index=-1
Do
    dt=Min(0.06,DeltaTime())
    t+=dt
    age+=dt
    Dim tap As Boolean=MouseHit(1)
    If KeyHit(KEY_L) OrElse (tap AndAlso MouseY()<72 AndAlso MouseX()>590) Then
        germanMode=Not germanMode
        index=-1
        StopSpeech
    End If
    If KeyHit(KEY_V) OrElse (tap AndAlso MouseY()>=372 AndAlso MouseX()<586) Then
        index+=1
        If SpeechVoice(index)="" Then index=-1
    End If
    language="en-US"
    If germanMode Then language="de-DE"
    voiceName=language
    If index>=0 Then voiceName=SpeechVoice(index)
    chosen=-1
    If KeyHit(KEY_SPACE) OrElse (tap AndAlso MouseY()>=254 AndAlso MouseY()<372) Then chosen=lineNo
    For i=0 To 3
        If KeyHit(KEY_1+i) OrElse (tap AndAlso MouseX()>=479 AndAlso MouseX()<761 AndAlso MouseY()>=83+i*42 AndAlso MouseY()<120+i*42) Then chosen=i
    Next
    If KeyHit(KEY_X) OrElse (tap AndAlso MouseY()>=372 AndAlso MouseX()>=586) Then
        StopSpeech
        SynthStop
        age=20
    End If
    If chosen>=0 Then
        lineNo=chosen
        StopSpeech
        age=0
        SynthNote 1,79,80,0.43,-0.36
        SynthNote 1,86,120,0.35,0.36,95
        SynthNote 2,43+chosen*2,1850,0.19
        SynthNote 2,50+chosen*2,1850,0.15
        voiceRate=0.95
        voicePitch=0.83
        If role(chosen)="PILOT" Then voicePitch=1.21
        If chosen=2 Then
            voiceRate=0.82
            voicePitch=0.65
        End If
        If germanMode Then Speak german(chosen),voiceName,voiceRate,voicePitch Else Speak english(chosen),voiceName,voiceRate,voicePitch
    End If
    active=Speaking()
    If age>3 AndAlso age<19 AndAlso Not active Then
        lineNo=(lineNo+1) Mod 4
        age=20
    End If
    If germanMode Then caption=german(lineNo) Else caption=english(lineNo)
    Cls &H071421
    For j=0 To 140
        x=24+(j*1237 Mod 430)
        y=64+(j*j*17 Mod 181)
        Circle x,y,0.7+0.5*Cos(t+j),&H99C6DD
    Next
    For i=6 To 1 Step -1
        Circle 226,164,67+i*2,RGB(8,99-i*12,114-i*10)
    Next
    For i=-65 To 65
        r=Sqr(65*65-i*i)
        Line 226-r,164+i,226+r,164+i,RGB(40+CInt((i+65)*0.43),123-i,154-i)
    Next
    Circle 243,174,61,&H112C48
    For i=0 To 166
        a=i*0.03785
        If Sin(a)>0 Then
            px=226+144*Cos(a)
            py=164+28*Sin(a)-43*Cos(a)
            Line CInt(px),CInt(py),CInt(px+12*Cos(a)),CInt(py+9*Sin(a)),&HEFC88F
        End If
    Next
    px=226+177*Cos(t*0.46)
    py=164-62*Sin(t*0.46)
    Rect px-18,py-4,36,8,&HCFDDEE
    Rect px-6,py-8,12,16,&HFFCE88
    If active Then Circle px,py,19+7*Sin(7*t),&H6AFBCD,False
    TextSize 24
    DrawText 32,22,"VOICE LINK",&HF0E6D0
    TextSize 12
    DrawText 240,33,"ORBITAL RELAY   /   04 MESSAGES",&H79ABB5
    DrawText 632,33,"L    /    " & language,&H95FED8
    For i=0 To 3
        y=83+42*i
        col=&H102E40
        If i=lineNo Then col=&H21615F
        Rect 479,y,282,36,col
        TextSize 14
        DrawText 495,y+10,Str(i+1) & "     " & role(i),&HE2FBF1
        If i=lineNo Then DrawText 714,y+10,">",&HFFDB84
    Next
    Rect 31,268,730,95,&H11293D
    Rect 31,268,4,95,&H90F6D3
    TextSize 12
    If active Then
        DrawText 52,282,"ON AIR   /   " & role(lineNo),&H87FFCB
    Else
        DrawText 52,282,"SPACE   /   PLAY     1 - 4   /   SELECT",&H8ED4CE
    End If
    TextSize 18
    DrawText 52,313,caption,&HFFF1D6
    TextSize 12
    If SpeechVoice(0)="" Then voiceName="NO LOCAL VOICE   /   CAPTIONS"
    DrawText 32,392,"V   /   VOICE    " & Left(voiceName,49),&H9FC3DB
    DrawText 602,392,"X  STOP   ESC  EXIT",&HFFCC92
    Flip
Loop Until KeyHit(KEY_ESCAPE)
StopSpeech
