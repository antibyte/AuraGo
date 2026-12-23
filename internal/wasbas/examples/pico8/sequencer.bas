' sequencer.bas - 32-note effect lanes and four-channel pattern editor.
Import Studio
Import Hardware
Import Tracker

Dim fxId As Integer, tune As Integer, wave As Integer, level As Integer = 5, effect As Integer
Dim audition As Boolean, audioTick As Integer

Function CycleValue(x As Integer,y As Integer,w As Integer,title As String,v As Integer,slots As Integer) As Integer
    If TileButton(x,y,34,"-") Then v = (v+slots-1) Mod slots
    If TileButton(x+w-34,y,34,"+") Then v = (v+1) Mod slots
    LabelAt x+46,y+7,title & " " & v
    Return v
End Function

Sub Preview(id As Integer,pattern As Integer)
    Dim i As Integer
    Silence
    For i = 12544 To 17151
        ram(i) = rom(i)
    Next
    If id>=0 Then PlayFx id,0,0,32 Else StartSong pattern,15
    audition = True
    audioTick = Millisecs()
    AdvanceSound
End Sub

Public Sub AudioPage(patterns As Boolean)
    Cls &H0E1224
    TextSize 15
    If audition And Millisecs()-audioTick>=1000\hz Then
        audioTick = Millisecs()
        AdvanceSound
    End If
    If TileButton(408,12,88,"Stop") Then
        Silence
        audition = False
    End If
    If patterns Then MusicPage Else EffectsPage
End Sub

Sub EffectsPage()
    Dim p As Integer, i As Integer, v As Integer, x As Integer, y As Integer, speed As Integer
    fxId = CycleValue(16,12,202,"SFX",fxId,64)
    p = 12800+68*fxId
    If TileButton(288,12,112,"Play SFX") Then Preview fxId,-1
    speed = Max(1,rom(p+65))
    i = CycleValue(16,53,202,"Speed",speed,256)
    If speed<>i Then ChangeByte p+65,Max(1,i)
    i = CycleValue(236,53,260,"Loop from",Min(31,rom(p+66)),32)
    If i<>rom(p+66) Then ChangeByte p+66,i
    i = CycleValue(236,91,260,"Loop to",Min(32,rom(p+67)),33)
    If i<>rom(p+67) Then ChangeByte p+67,i
    LabelAt 16,99,"PITCH    /    0 - 63",&H65EAD7
    For i = 0 To 31
        x = 16+i*15
        Rect x,137,14,256,&H1B233D
        If i Mod 4=0 Then Rect x,137,14,256,&H273250
        If soundId(0)=fxId And noteAt(0)=i+1 Then Rect x,137,14,256,&H425777
        If drag And Hit(x,137,15,256) Then
            v = (392-my)\4+wave*64+level*512+effect*4096
            ChangeByte p+2*i,v And 255
            ChangeByte p+2*i+1,v >> 8
            If rom(p+65)=0 Then ChangeByte p+65,8
        End If
        v = rom(p+2*i)+256*rom(p+2*i+1)
        If (v And 3584)<>0 Then
            y = 389-4*(v And 63)
            Rect x+1,y,12,5,palette(8+((v >> 6) And 7))
            Rect x+2,395,Max(1,((v >> 9) And 7)*2),4,&HEEE8CE
        End If
    Next
    wave = CycleValue(16,410,228,"Wave",wave,8)
    level = CycleValue(260,410,236,"Volume",level,8)
    effect = CycleValue(16,450,228,"Effect",effect,8)
    LabelAt 260,458,"Volume 0 erases a note.",&H9AAAD1
End Sub

Sub MusicPage()
    Dim i As Integer, addr As Integer, y As Integer, v As Integer, n As Integer, title As String
    tune = CycleValue(16,12,238,"Pattern",tune,64)
    If TileButton(288,12,112,"Play song") Then Preview -1,tune
    LabelAt 16,68,"CHANNEL      SOUND EFFECT                  FLAGS",&H65EAD7
    For i = 0 To 3
        addr = 12544+tune*4+i
        y = 105+i*64
        LabelAt 43,y+8,Str(i+1)
        v = rom(addr) And 127
        n = CycleValue(105,y,202,"SFX",Min(64,v),65)
        If n<>Min(64,v) Then
            If n=64 Then n += i
            ChangeByte addr,(rom(addr) And 128)+n
        End If
        If v>=64 Then LabelAt 183,y+34,"Off",&HFFA0B6
        If i<3 Then
            If i=0 Then title = "Loop start"
            If i=1 Then title = "Loop end"
            If i=2 Then title = "Stop here"
            If TileButton(346,y,150,title,rom(addr)>=128) Then ChangeByte addr,rom(addr) Xor 128
        End If
    Next
    LabelAt 16,386,"Pick a sound from 0 to 63. Use 64 for silence."
    LabelAt 16,414,"The song advances after the longest effect."
    If song>=0 Then LabelAt 16,457,"PLAYING    /    PATTERN " & song,&H65EAD7
End Sub
