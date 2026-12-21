' show.bas - the director: the states of the evening (title card, the one question to the speech model, parrot words,
' curtains up, the tale line by line with the parrot's turns, the finale, the idle stage, curtains down for a language
' change, the language card) and the keys and clicks. Stage acts are in cues.bas, voices in voice.bas.
Import util
Import lights
Import stage
Import captain
Import parrot
Import tale
Import voice
Import cues
Import cam
Import cards
Import ui
Import snd

Const TITLET = 2.6
Public Dim state, lang, ln, phase, prepPos, askN, repLeft, nextLang As Integer
Public Dim stT, lt, finT, pT As Double
Public Dim curtain, dolly, speakF, hintT As Double
Public Dim drag As Boolean
Public Dim dragX, dragY As Integer
Dim pendingLang As Integer
Dim cueDt As Double
Dim openDone, flown, uiOn As Boolean

' StartShow builds the voice side and the first state.
Public Sub StartShow()
    InitTale
    InitCues
    lang = 1
    uiLang = 1
    titleA = 1
    ResetShow
    state = 0
    stT = 0
End Sub

' ResetShow puts the stage back to the beginning of the tale.
Sub ResetShow()
    ResetCues
    ResetParrot
    ResetCaptain
    ln = 0: phase = 0: lt = 0: finT = -1: curtain = 0: flown = False: dolly = 0.65
    mallT = -1
    Curtains 0
End Sub

' Go sets a new state and starts its clock.
Sub Go(s As Integer)
    state = s
    stT = 0
End Sub

' Restart closes the curtains and, after the language card, tells the tale again in language l.
Public Sub Restart(l As Integer)
    If state < 3 OrElse state > 5 Then Exit Sub
    Silence
    ParrotHome
    uiLine = 0
    parrotTurn = False
    If l <> lang Then Print "LANGUAGE " & LangCode(l)
    pendingLang = l
    BuildVoices l
    cardLang = l
    uiLang = l
    Go 6
End Sub

' Step runs one frame of the show: the state machine, then the stage and the lights.
Public Sub RunShow(t As Double, dt As Double)
    stT += dt
    lt += dt
    If finT >= 0 Then finT += dt
    UpdateStates dt
    cueDt += dt
    If frm Mod 2 = 0 Then
        RunCues ln, lt, finT, cueDt, t
        cueDt = 0
    End If
    Dim spk As Double = 0
    If state = 3 AndAlso phase = 0 Then spk = 1
    speakF = Approach(speakF, spk, 3, dt)
    SetStage t, dt
    UpdateDust dt
    FootGlow foot * (1 - 0.45 * mood)
    ApplyLights
End Sub

' UpdateStates is the state machine of the evening.
Sub UpdateStates(dt As Double)
    If state = 0 Then
        house = 0.62 * Ease(stT / 1.6)
        foot = 0.5 * Ease((stT - 0.4) / 1.6)
        warmP = Max(0.0, NarratorProgress())
        If stT > TITLET Then
            warming = True
            askN += 1
            If askN > 2 AndAlso Not Loading() Then
                Decide
                BuildVoices lang
                prepPos = 0
                Go 1
            End If
        End If
    ElseIf state = 1 Then
        warmP = (prepPos + 0.0) / 4.0
        If PrepareWord(lang, prepPos) Then
            warming = False
            warmP = 1
            Go 2
            PrintTale
            SeaBed True
        End If
    ElseIf state = 2 Then
        Opening dt
    ElseIf state = 3 Then
        Telling dt
    ElseIf state = 4 Then
        If stT > 0.4 AndAlso Not flown Then
            flown = True
            StartFlight
        End If
        If finT > 6.4 Then Go 5
    ElseIf state = 5 Then
        house = Approach(house, 1, 2, dt)
    ElseIf state = 6 Then
        Closing dt
    ElseIf state = 7 Then
        warmP = Max((prepPos + 0.0) / 4.0, Clamp01(stT / 2.4))
        cardA = Approach(cardA, 1, 6, dt)
        If PrepareWord(pendingLang, prepPos) AndAlso stT > 2.6 Then
            warmP = 1
            lang = pendingLang
            uiLang = lang
            PrintTale
            ResetShow
            Go 2
        End If
    End If
    If state <> 7 AndAlso state <> 6 Then cardA = Approach(cardA, 0, 5, dt)
    If state >= 2 Then titleA = Approach(titleA, 0, 3, dt)
    If state >= 3 Then uiOn = True
    idleHint = (state = 5)
    If state = 5 Then finish = Min(2.0, finish + dt) Else finish = 0
    If uiOn Then uiA = Approach(uiA, 1, 2, dt)
End Sub

' Loading is True while the speech model is still on its way in (the ring shows its progress and the frames keep
' coming); it gives up after two minutes, and it is False at once when there is no model or it is ready.
Function Loading() As Boolean
    Dim p As Double = NarratorProgress()
    Return Not NarratorReady() AndAlso p > 0.001 AndAlso p < 0.999 AndAlso stT < 120
End Function

' PrintTale writes the golden's TALE line for the language of this run.
Sub PrintTale()
    Print "TALE " & LangCode(lang) & " lines=6 words=" & TotalWords(lang) & " syllables=" & TotalSyllables(lang)
End Sub

' Opening: the house lights come up, the footlights, the curtains sweep aside, the captain lifts his head.
Sub Opening(dt As Double)
    house = Max(house, Ease(stT / 1.6))
    foot = Max(foot, Ease((stT - 0.7) / 1.5))
    If stT > 0.9 AndAlso Not openDone Then
        openDone = True
        Creak
    End If
    curtain = Ease((stT - 0.9) / 3.6)
    Curtains curtain
    dolly = 0.65 * (1 - EaseOut(stT / 6.5))
    If stT > 4.2 Then
        openDone = False
        ln = 1
        phase = 0
        lt = 0
        StartLine lang, 1
        uiLine = 1
        subA = 0
        Go 3
    End If
End Sub

' Telling runs the three phases of a tale step: the line, the parrot's turn, the pause.
Sub Telling(dt As Double)
    Dim k As Integer
    subA = Min(1.0, subA + dt * 4)
    If phase = 0 Then
        Dim over As Boolean = UpdateLine(dt)
        lt = lineClock
        If over Then
            Print "LINE " & ln & " done"
            k = ParrotIndex(ln)
            If k >= 0 Then
                phase = 1
                If k Mod 2 = 0 Then repLeft = 2 Else repLeft = 1
                SayWord k
            Else
                phase = 2
                pT = 0
            End If
        End If
    ElseIf phase = 1 Then
        pT += dt
        If pT > ParrotLength() + 0.35 Then
            repLeft -= 1
            If repLeft > 0 Then
                SayWord ParrotIndex(ln)
            Else
                phase = 2
                pT = 0
                parrotTurn = False
            End If
        End If
    Else
        pT += dt
        If pT > 0.7 Then
            If ln >= NLINE Then
                ln = 0
                finT = 0
                uiLine = 0
                Go 4
            Else
                ln += 1
                lt = 0
                phase = 0
                StartLine lang, ln
                uiLine = ln
                subA = 0
            End If
        End If
    End If
End Sub

' ParrotIndex is the parrot word that follows line n (0 to 3), or -1 when the parrot is silent after it.
Function ParrotIndex(n As Integer) As Integer
    If n = 1 Then Return 0
    If n = 3 Then Return 1
    If n = 4 Then Return 2
    If n = 6 Then Return 3
    Return -1
End Function

' SayWord starts one of the parrot's repetitions.
Sub SayWord(k As Integer)
    pT = 0
    ParrotHop
    ParrotSay lang, k, 1.5
    parrotText = ParrotWord(lang, k)
    parrotTurn = True
    Print "PARROT " & parrotText
End Sub

' Closing: the tale ends, the stage goes quiet and the curtains close; then the language card.
Sub Closing(dt As Double)
    curtain = 1 - Ease(stT / 2.2)
    Curtains curtain
    If stT < 0.1 Then Creak
    house = Approach(house, 0.75, 2, dt)
    dolly = Approach(dolly, 0.65, 1.2, dt)
    cardA = Approach(cardA, Ease((stT - 1.5) / 0.6), 8, dt)
    mood = Approach(mood, 0, 2, dt)
    If stT > 2.3 Then
        prepPos = 0
        Go 7
    End If
End Sub

' SetStage feeds the actors: the captain's gesture, bow, look and mouth, the parrot's tilt and beak, and the camera.
Sub SetStage(t As Double, dt As Double)
    Dim bow, look, up, lv As Double
    capGest = ln
    If ln = 0 AndAlso finT >= 0 Then capGest = 6
    If ln = 1 AndAlso lt > 0.2 AndAlso lt < 1.4 Then bow = 1
    If finT > 0.3 AndAlso finT < 1.9 Then bow = 1
    If ln = 1 AndAlso lt > 3.1 Then look = 0.8
    If ln = 4 AndAlso lt > 1 Then look = 0.9
    up = -1
    If state = 2 Then up = Ease((stT - 2.4) / 1.0) - 1
    If state >= 3 AndAlso state <> 6 AndAlso state <> 7 Then up = 0
    If state = 6 OrElse state = 7 Then up = 0
    If state = 3 AndAlso phase = 0 Then lv = level
    UpdateCaptain t, dt, lv, bow, look, up
    If state = 3 AndAlso phase = 0 Then ParrotListen 1 Else ParrotListen 0
    UpdateParrotVoice dt
    ParrotBeak pBeakLvl
    UpdateParrot t, dt
    UpdateCamera t, dt, speakF, dolly, drag, dragX, dragY
    If state = 3 AndAlso phase <> 1 Then parrotTurn = False
    If uiOn Then hintT += dt
    hintA = Clamp01(10 - hintT) * Clamp01(hintT * 2)
End Sub
