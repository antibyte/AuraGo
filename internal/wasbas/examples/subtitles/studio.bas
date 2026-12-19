' studio.bas - the state of the studio (selected card, playhead, tour) and what the keys do. The playhead follows
' SoundPosition while a clip sounds and the demo's own clock otherwise.
Import Clips
Import Film
Import Lane
Import Panel
Import Work
Import Help
Public Dim sel As Integer, pt As Double, playing As Boolean, touring As Boolean = True, gap As Double, hinted As Boolean
Public Dim tt As Double, dt As Double, helpOn As Boolean, nCards As Integer, recording As Boolean, recSec As Double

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
    If recording Then DrawBackdrop YOU, tt Else DrawBackdrop sel, tt
    Rect 0, 0, 960, FY, &H05070E
    Rect 0, 0, FX, 540, &H05070E
    Rect FX + FW, 0, 12, 540, &H05070E
    Rect FX, FY + FH, FW, 8, &H05070E
    If recording Then DrawRec Else DrawSubs sel, pt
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

' RecordYou asks for the microphone and starts a recording that runs on the demo's clock (MicStart and MicStop do
' not wait), so the picture keeps moving: a countdown ring, a level meter and voice rings that follow MicLevel.
Public Sub RecordYou()
    If Not MicRequest() Then
        Notify "Microphone not available", tt
        Exit Sub
    End If
    StopPlay
    MicStart
    recording = True: recSec = 0
End Sub

' FinishRec stops the recording and queues it as the card "You".
Public Sub FinishRec()
    Dim h As Integer = MicStop()
    recording = False
    MicOff
    If h = 0 Then
        Notify "Microphone not available", tt
        Exit Sub
    End If
    ' The earlier recording is freed first, unless its transcription is running right now.
    If cSnd(YOU) <> 0 AndAlso aState(YOU) <> 2 Then FreeSound cSnd(YOU)
    cSnd(YOU) = h
    cDur(YOU) = SoundDuration(h)
    If cDur(YOU) < 1 Then cDur(YOU) = Max(1, recSec)
    aState(YOU) = 0: aN(YOU) = 0
    nCards = YOU + 1
    Pick YOU
    If aiOff OrElse Not Enqueue(YOU) Then Notify "Recorded. No AI model to transcribe it", tt
End Sub

' DrawRec paints the recording overlay on the film: the ring runs down six seconds, the bar shows MicLevel.
Sub DrawRec()
    Dim k As Integer, a As Double, cx As Double = FX + FW / 2, cy As Double = FY + 128, w As Integer
    LineWidth 5
    For k = 0 To 59
        a = -1.5708 + k * 0.10472
        If k < 60 - recSec * 10 Then SetAlpha 0.95 Else SetAlpha 0.18
        Line cx + 66 * Cos(a), cy + 66 * Sin(a), cx + 66 * Cos(a + 0.09), cy + 66 * Sin(a + 0.09), &HFF6A7A
    Next
    LineWidth 1
    SetAlpha 1
    Say CInt(cx) - 54, CInt(cy) - 20, "REC", &HFF6A7A, 28
    Say CInt(cx) - 40, CInt(cy) + 12, Str(CInt(Max(0, 6 - recSec) * 10) / 10) & " s", &HFFFFFF, 20
    w = CInt(240 * Clamp01(vox))
    Rect cx - 120, FY + 222, 240, 12, &H0A0E1C
    Rect cx - 120, FY + 222, w, 12, &H8DF0C0
    Rect cx - 120, FY + 222, 240, 12, &H3A4580, False
    Say CInt(cx) - 120, FY + 238, "microphone level - R or Space stops", &H9AA6D0, 15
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
    If recording Then
        If kR OrElse kSp Then FinishRec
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
    Dim target As Double
    dt = Min(0.1, DeltaTime())
    tt = tt + dt
    ReadKeys
    If recording Then
        recSec = recSec + dt
        If recSec >= 6 Then FinishRec
    End If
    Pump
    target = 0
    If recording Then
        target = Clamp01(Max(0, MicLevel()) * 3)
    ElseIf playing Then
        BuildWave sel
        target = Level(sel, pt)
    End If
    vox = vox + (target - vox) * 0.22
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
