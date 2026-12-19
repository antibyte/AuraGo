' studio.bas - the state of the studio (selected card, playhead, tour) and what the keys do. The playhead follows
' SoundPosition while a clip sounds and the demo's own clock otherwise.
Import Clips
Import Film
Import Lane
Import Panel
Import Work
Import Help
Public Dim sel As Integer, pt As Double, playing As Boolean, touring As Boolean = True, gap As Double, hinted As Boolean
Public Dim tt As Double, dt As Double, helpOn As Boolean, nCards As Integer

Public Sub StopPlay()
    If playing AndAlso cSnd(sel) <> 0 Then StopSound cSnd(sel)
    playing = False
End Sub

' Play starts the clip of the selected card from its beginning (a sound has no seek).
Public Sub Play()
    StopPlay
    pt = 0
    playing = True
    If cSnd(sel) <> 0 Then PlaySound cSnd(sel)
End Sub

' Pick selects a card (wrapping around), stops the sound and lays out its subtitle pages.
Public Sub Pick(c As Integer)
    Dim k As Integer = c
    If k < 0 Then k = nCards - 1
    If k >= nCards Then k = 0
    StopPlay
    sel = k: pt = 0: gap = 0
    Layout sel
    If sel = YOU Then Print "CLIP you words=" & DN(sel) & " ai" Else Print "CLIP " & cLang(sel) & " words=" & DN(sel) & " prepared"
End Sub

' Step moves the playhead to the previous or next word and keeps it there.
Public Sub StepWord(dir As Integer)
    Dim cur As Integer = WordAt(sel, pt + 0.01), n As Integer = DN(sel)
    If n = 0 Then Exit Sub
    StopPlay
    If dir > 0 Then
        cur = Min(n - 1, cur + 1)
    ElseIf cur < 0 OrElse pt - DS(sel, cur) <= 0.3 Then
        cur = Max(0, cur - 1)
    End If
    pt = DS(sel, cur) + 0.02
End Sub

Public Sub DrawAll()
    SetBlend 0
    SetAlpha 1
    Cls &H05070E
    DrawBackdrop sel, tt
    Rect 0, 0, 960, FY, &H05070E
    Rect 0, 0, FX, 540, &H05070E
    Rect FX + FW, 0, 12, 540, &H05070E
    Rect FX, FY + FH, FW, 8, &H05070E
    DrawSubs sel, pt
    DrawBadge sel, touring
    DrawModel AiReady() AndAlso Not aiOff, AiProgress(), asked, banner
    DrawLane sel, pt, tt
    DrawCompare sel, aiOff
    DrawKeys HintName()
    DrawRail sel, tt, nCards
    DrawNote tt, sel
    If helpOn Then DrawHelp
End Sub

' AskAi queues the selected card (all = False) or every shipped clip. The first failure says it once.
Public Sub AskAi(all As Boolean)
    Dim c As Integer, added As Boolean
    If aiOff Then Exit Sub
    If all Then
        For c = 0 To nClips - 1
            If Enqueue(c) Then added = True
        Next
    Else
        added = Enqueue(sel)
    End If
    If added Then Notify "Transcribing with the AI model ...", tt
End Sub

' RecordYou asks for the microphone, records six seconds (the call waits) and queues the recording as the card "You".
Public Sub RecordYou()
    Dim h As Integer
    If Not MicRequest() Then
        Notify "Microphone not available", tt
        Exit Sub
    End If
    StopPlay
    Notify "Recording for 6 seconds - speak now", tt
    DrawAll
    Flip
    h = MicRecord(6)
    MicOff
    If h = 0 Then
        Notify "Microphone not available", tt
        Exit Sub
    End If
    cSnd(YOU) = h
    cDur(YOU) = SoundDuration(h)
    If cDur(YOU) < 1 Then cDur(YOU) = 6
    aState(YOU) = 0: aN(YOU) = 0
    nCards = YOU + 1
    Pick YOU
    If aiOff OrElse Not Enqueue(YOU) Then Notify "Recorded. No AI model to transcribe it", tt
End Sub

Public Sub ReadKeys()
    Dim ch As String, any As Boolean, kUp As Boolean, kDn As Boolean, kLf As Boolean, kRt As Boolean
    Dim kSp As Boolean, kT As Boolean, kA As Boolean, kR As Boolean, kL As Boolean, kM As Boolean, kH As Boolean
    Do
        ch = InKey
        If ch = "" Then Exit Do
        any = True
    Loop
    kUp = KeyHit(KEY_UP): kDn = KeyHit(KEY_DOWN): kLf = KeyHit(KEY_LEFT): kRt = KeyHit(KEY_RIGHT)
    kSp = KeyHit(KEY_SPACE): kT = KeyHit(KEY_T): kA = KeyHit(KEY_A): kR = KeyHit(KEY_R)
    kL = KeyHit(KEY_L): kM = KeyHit(KEY_M): kH = KeyHit(KEY_H)
    If kUp OrElse kDn OrElse kLf OrElse kRt OrElse kSp OrElse kT OrElse kA OrElse kR OrElse kL OrElse kM OrElse kH Then any = True
    If Not any Then Exit Sub
    touring = False
    If helpOn Then
        helpOn = False
        Exit Sub
    End If
    If kUp Then Pick sel - 1
    If kDn Then Pick sel + 1
    If kSp Then
        If playing Then StopPlay Else Play
    End If
    If kLf Then StepWord -1
    If kRt Then StepWord 1
    If kT Then AskAi False
    If kA Then AskAi True
    If kR Then RecordYou
    If kL Then
        NextHint
        Notify "Language hint for your recording: " & HintName(), tt
    End If
    If kM Then
        If aiOff Then Print "MEASURE unavailable: AI model missing" Else StartMeasure
    End If
    If kH Then helpOn = True
End Sub

' Tick runs the logic of one frame: keys, the job pump, the playhead and the tour.
Public Sub Tick()
    dt = Min(0.1, DeltaTime())
    tt = tt + dt
    ReadKeys
    Pump
    If fresh >= 0 Then
        If fresh = sel Then Layout sel
        fresh = -1
    End If
    If aiOff AndAlso Not hinted Then
        hinted = True
        Notify "No AI model here - the prepared subtitles go on", tt
    End If
    If playing Then
        If cSnd(sel) <> 0 AndAlso SoundPlaying(cSnd(sel)) Then pt = SoundPosition(cSnd(sel)) Else pt = pt + dt
        If pt >= cDur(sel) + 0.2 AndAlso (cSnd(sel) = 0 OrElse Not SoundPlaying(cSnd(sel))) Then
            playing = False
            pt = cDur(sel)
        End If
    ElseIf touring Then
        gap = gap + dt
        If gap >= 1.1 Then
            Pick sel + 1
            Play
        End If
    End If
End Sub

Public Sub Start()
    InitWork
    LoadClips
    nCards = nClips
    Pick 0
    If touring Then Play
End Sub
