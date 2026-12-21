' voice.bas - how the captain and the parrot get their voices. Decide asks NarratorWait once: with the speech model the
' line is spoken by Narrate and the words and the mouth follow Narrating and NarrationLevel; without it (mode 2) a silent
' rehearsal runs the same lines on the same word clock and the parrot chirps with Bfxr sounds. Errors never stop the show:
' 95 switches to the rehearsal for good, 96 retries with the default voice, anything else shows a notice.
Import util
Import tale
Import parrot
Import wclock

Public Dim mode As Integer
Public Dim level, pBeakLvl, lineClock As Double
Public Dim shown, curVoice As Integer
Public Dim notice As String
Public Dim prepared(79) As Boolean
Public Dim vList(15) As Integer
Public Dim nVoice As Integer
Dim pSnd(319), savedVoice(4) As Integer
Dim chirp(3) As Integer
Dim plainVoice, gotStart, announced As Boolean
Dim speakLang As Integer
Dim silentLine As Boolean
Dim parrotT, parrotLen As Double

' Decide runs once after the title card: it waits for the speech model, then picks speech (1) or the silent
' rehearsal (2). It also makes the four chirps of the rehearsal.
Public Sub Decide()
    Dim ok As Boolean
    Try
        ok = NarratorWait()
    Catch e As RuntimeError
        ok = False
    End Try
    chirp(0) = Bfxr("jump")
    chirp(1) = Bfxr("coin")
    chirp(2) = Bfxr("bounce")
    chirp(3) = Bfxr("select")
    If ok Then
        mode = 1
    Else
        GoSilent
    End If
End Sub

' GoSilent switches to the silent rehearsal for the rest of the run.
Sub GoSilent()
    mode = 2
    If Not announced Then Print "NARRATOR unavailable: speech model missing"
    announced = True
End Sub

' Fail handles a speech error number: 95 means the model is gone, 96 a voice that does not fit (retry with the
' default voice), anything else gets a one-line notice. It returns True when the call may be tried once more.
Function Fail(n As Integer) As Boolean
    If n = 95 Then
        GoSilent
    ElseIf n = 96 AndAlso Not plainVoice Then
        plainVoice = True
        notice = "Voice not available: using the default voice"
        Return True
    Else
        notice = "Speech error " & n & ": the show goes on silently"
        silentLine = True
    End If
    Return False
End Function

' VoiceArg is the voice name of the choice, or the language code when the language has no voice in the list.
Function VoiceArg(l As Integer, ix As Integer) As String
    If plainVoice OrElse nVoice = 0 Then Return LangCode(l)
    Return NarratorVoice(vList(ix))
End Function

' BuildVoices lists the voices that fit language l (all voices when none fits) and picks the one chosen last time.
Public Sub BuildVoices(l As Integer)
    Dim i As Integer
    nVoice = 0
    speakLang = l
    If mode = 1 Then
        For i = 0 To NarratorVoices() - 1
            If NarratorLanguage(i) = LangCode(l) AndAlso nVoice < 16 Then
                vList(nVoice) = i
                nVoice += 1
            End If
        Next
        If nVoice = 0 Then
            For i = 0 To Min(15, NarratorVoices() - 1)
                vList(nVoice) = i
                nVoice += 1
            Next
        End If
    End If
    curVoice = Max(0, Min(savedVoice(l), nVoice - 1))
End Sub

Public Function VoiceLabel(j As Integer) As String
    Return NarratorVoice(vList(j))
End Function

Public Function VoiceTag(j As Integer) As String
    Return UCase(NarratorLanguage(vList(j)))
End Function

' ChooseVoice makes voice j of the list the captain's (V cycles, a click picks); the show restarts with it.
Public Sub ChooseVoice(j As Integer)
    If nVoice > 0 Then curVoice = Max(0, Min(j, nVoice - 1))
    savedVoice(speakLang) = curVoice
    plainVoice = False
End Sub

' ParrotVoice is the voice index of the parrot: another voice of the language when there is one.
Function ParrotVoice() As Integer
    If nVoice > 1 Then Return (curVoice + 1) Mod nVoice
    Return curVoice
End Function

' PrepareWord makes the next parrot word of language l with SpeechSound (it waits about 0.5 s) and returns True when
' all four are ready. Silent mode has nothing to make. The sounds are kept per language and parrot voice.
Public Function PrepareWord(l As Integer, ByRef pos As Integer) As Boolean
    Dim again As Boolean
    Dim key As Integer = l * 16 + ParrotVoice()
    If mode <> 1 OrElse prepared(key) Then Return True
    Do
        again = False
        Try
            pSnd(key * 4 + pos) = SpeechSound(ParrotWord(l, pos), VoiceArg(l, ParrotVoice()), LangCode(l))
        Catch e As RuntimeError
            again = Fail(e.Number)
            If mode <> 1 Then Return True
            If Not again Then pSnd(key * 4 + pos) = 0
        End Try
    Loop While again
    pos += 1
    If pos >= 4 Then
        prepared(key) = True
        pos = 0
        Return True
    End If
    Return False
End Function

' StartLine begins line i (1 to 6) in language l: it plans the word clock and, with speech, queues the line.
Public Sub StartLine(l As Integer, i As Integer)
    Dim again As Boolean
    Plan LineText(l, i), l
    lineT = 0
    shown = 0
    level = 0
    gotStart = False
    vStart = -1: clk = 0: spd = 1: lastAR = 0: lastAP = 0: lowRun = 0: lineClock = 0
    nextB = 0: dipB = -1
    inDip = False: finalDip = False
    silentLine = (mode <> 1)
    If mode = 1 Then
        Do
            again = False
            Try
                Narrate LineText(l, i), VoiceArg(l, curVoice), LangCode(l)
            Catch e As RuntimeError
                again = Fail(e.Number)
            End Try
        Loop While again
    End If
End Sub

' UpdateLine advances the line by dt and returns True when it is over. With speech the word clock follows the voice
' (SpeechClock), so neither the words nor the stage cues, which run on lineClock, get ahead of a line that is still being
' spoken, and a slow voice is never cut off; the line is over when Narrating falls and then the whole line is bright.
Public Function UpdateLine(dt As Double) As Boolean
    Dim k As Integer
    Dim lv As Double
    lineT += dt
    If mode = 1 AndAlso Not silentLine Then
        Dim isOn As Boolean = Narrating()
        lv = NarrationLevel()
        If isOn Then gotStart = True
        level = lv
        SpeechClock lv, dt
        lineClock = clk
        If gotStart AndAlso Not isOn Then
            shown = nW
            level = 0
            Return True
        End If
        If Not gotStart AndAlso lineT > 3 Then silentLine = True
        If lineT > planDur * 8 + 60 Then
            StopNarrating
            shown = nW
            Return True
        End If
        shown = ShownWords()
        Return False
    End If
    lineClock = lineT
    level = Envelope(lineT)
    k = 0
    Do While k < nW AndAlso wT0(k) <= lineT
        k += 1
    Loop
    shown = k
    If lineT >= planDur Then
        shown = nW
        level = 0
        Return True
    End If
    Return False
End Function

' Silence stops any narration (language change, restart, exit).
Public Sub Silence()
    If mode = 1 Then
        Try
            StopNarrating
        Catch e As RuntimeError
            notice = ""
        End Try
    End If
    level = 0
End Sub

' ParrotSay lets the parrot say word k of language l once, with pitch 1.3 and her own position. It sets the beak clock.
Public Sub ParrotSay(l As Integer, k As Integer, vol As Double)
    Dim h As Integer = 0
    Dim key As Integer = l * 16 + ParrotVoice()
    parrotT = 0
    parrotLen = 0.6
    If mode = 1 AndAlso prepared(key) Then h = pSnd(key * 4 + k)
    If h <> 0 Then
        EmitSound h, parrot, vol, 1.3
        parrotLen = Max(0.4, SoundDuration(h) / 1.3)
    Else
        EmitSound chirp(k), parrot, vol * 0.7, 1.5 + 0.12 * k
        EmitSound chirp((k + 2) Mod 4), parrot, vol * 0.5, 2.0 + 0.1 * k
    End If
End Sub

' UpdateParrotVoice runs the beak: it opens and shuts with the word's syllables while the word lasts.
Public Sub UpdateParrotVoice(dt As Double)
    parrotT += dt
    If parrotT < parrotLen Then
        pBeakLvl = 0.5 + 0.5 * Sin(parrotT * 24)
    Else
        pBeakLvl = 0
    End If
End Sub

Public Function ParrotLength() As Double
    Return parrotLen
End Function
