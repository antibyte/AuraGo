' tracker.bas - four voices reading PICO note words and song patterns from RAM.
Import Hardware
Import Values
Public Dim soundId(3) As Integer, noteAt(3) As Integer, song As Integer
Dim remain(3) As Double, endNote(3) As Integer, backing(3) As Boolean
Dim loopStart As Integer, songClock As Double, songMask As Integer
Dim releaseLoop(3) As Boolean

Public Sub Quiet()
    Dim i As Integer
    For i = 1 To 4
        SynthStop i
    Next
End Sub

Public Sub Silence()
    Dim i As Integer
    For i = 0 To 3
        If soundId(i)>=0 Then SynthStop i+1
        soundId(i) = -1
        backing(i) = False
    Next
    song = -1
End Sub

Public Sub PlayFx(id As Integer, ch As Integer, offset As Integer, count As Integer)
    Dim i As Integer, fallback As Integer = -1
    If ch < 0 Then
        If id < 0 Or ch = -2 Then
            For i = 0 To 3
                If ch<>-2 Or soundId(i)=id Then PlayFx Min(id,-1),i,0,0
            Next
            Return
        End If
        ' Retrigger an effect or use a free voice before interrupting music.
        For i = 0 To 3
            If Not backing(i) Then
                If soundId(i) = id Then
                    ch = i
                    Exit For
                End If
                If ch < 0 And soundId(i) < 0 Then ch = i
                If fallback < 0 Then fallback = i
            End If
        Next
        If ch < 0 Then ch = Max(0,fallback)
    End If
    If ch>3 Then Return
    If id=-2 Then
        releaseLoop(ch) = True
        Return
    End If
    If soundId(ch)>=0 Then SynthStop ch+1
    soundId(ch) = -1
    backing(ch) = False
    If id<0 Or id>63 Or offset>=32 Then Return
    soundId(ch) = id
    remain(ch) = 0
    noteAt(ch) = Max(0,offset)
    endNote(ch) = 32
    If count > 0 Then endNote(ch) = Min(32,offset+count)
    releaseLoop(ch) = False
End Sub

Public Sub StartSong(pattern As Integer, mask As Integer)
    Dim i As Integer, id As Integer, duration As Integer, addr As Integer
    For i = 0 To 3
        If backing(i) Then PlayFx -1,i,0,0
    Next
    song = -1
    If pattern<0 Or pattern>63 Then Return
    song = pattern
    songMask = mask
    addr = &H3100+4*pattern
    If (ram(addr) And 128) <> 0 Or pattern = 0 Then loopStart = pattern
    For i = 0 To 3
        id = ram(addr+i) And 127
        If id<64 And (mask And (1 << i))<>0 Then
            PlayFx id,i,0,32
            backing(i) = True
            duration = Max(duration,Max(1,ram(&H3200+68*id+65))*32)
        End If
    Next
    songClock = duration
    If duration = 0 Then song = -1
End Sub

Sub TriggerNote(ch As Integer,p As Integer,speed As Integer)
    Dim v As Integer = CInt(ReadMem(p,2)), level As Double = ((v >> 9) And 7)/7.0
    Dim wave As Integer = (v >> 6) And 7, fx As Integer = (v >> 12) And 7
    Dim pitch As Double = 24+(v And 63), lengthMs As Integer = Max(10,CInt(speed*1000.0/120.0))
    Dim patch As String, attack As Integer = 2, decay As Integer = 5, sustain As Double = 0.9
    If muted Or level=0 Then
        SynthStop ch+1
        Return
    End If
    Select Case wave
        Case 0,1
            patch = "triangle"
        Case 2
            patch = "saw"
        Case 3,4
            patch = "square"
        Case 5
            patch = "organ"
        Case 6
            patch = "noise"
        Case 7
            patch = "sine"
    End Select
    If fx=1 And noteAt(ch)>0 Then pitch = (pitch+24+(ram(p-2) And 63))*0.5
    If fx=2 Then pitch += 0.18*Sin(frameNo)
    If fx=3 Then pitch -= 5
    If fx=4 Then attack = lengthMs\2
    If fx=5 Then
        decay = lengthMs
        sustain = 0
    End If
    If fx>=6 Then pitch = 24+(ram(p-(noteAt(ch) And 3)*2+(frameNo And 3)*2) And 63)
    SynthPatch ch+1,patch
    SynthEnvelope ch+1,attack,decay,sustain,16
    SynthNote ch+1,pitch,lengthMs,level
End Sub

Public Sub AdvanceSound()
    Dim i As Integer,p As Integer,speed As Integer,loopA As Integer,loopB As Integer
    Dim amount As Double = 120.0/hz
    If waitingForAudio Then Return
    If song>=0 And songClock<=0 Then
        p = &H3100+song*4
        If (ram(p+2) And 128)<>0 Then
            StartSong -1,0
        ElseIf (ram(p+1) And 128)<>0 Then
            StartSong loopStart,songMask
        Else
            StartSong song+1,songMask
        End If
    End If
    If song>=0 Then songClock -= amount
    For i = 0 To 3
        If soundId(i)>=0 Then
            p = &H3200+soundId(i)*68
            speed = Max(1,ram(p+65))
            loopA = ram(p+66)
            loopB = ram(p+67)
            If remain(i) <= 0 Then
                If loopB>loopA And noteAt(i)>=loopB And Not releaseLoop(i) Then noteAt(i)=loopA
                If noteAt(i)>=endNote(i) Then
                    soundId(i) = -1
                Else
                    TriggerNote i,p+noteAt(i)*2,speed
                    noteAt(i) += 1
                    remain(i) += speed
                End If
            End If
            remain(i) -= amount
        End If
    Next
End Sub
