' voice.bas - speaking an order. F2 (or the line "v") asks for the microphone; each finished phrase becomes one clip, one StartTranscribe
' job turns it into text (whistle), and main.bas then shows "SAID <text>" and sends the text through the same pipeline as a typed line.
' F3 ("g") cycles the language hint: auto, en, de. F4 ("k") is the confirm switch: with it on, a heard line only fills the input line
' and Enter runs it, which is the safer way in a noisy room. One phrase is transcribed at a time; the others wait in the queue.
' Without a microphone, or without the speech model, a notice says so and typing goes on.
Import Deck
Public Dim voiceOn As Boolean, confirm As Boolean, hintN As Integer
Dim clip As Integer, busy As Boolean, tF As Integer, cancelled As Boolean
Dim tjob As Job(Of Transcript)

Public Function HintName() As String
    If hintN = 1 Then Return "en"
    If hintN = 2 Then Return "de"
    Return "auto"
End Function

Function HintCode() As String
    If hintN = 1 Then Return "en"
    If hintN = 2 Then Return "de"
    Return ""
End Function

Public Function Hearing() As Boolean
    Return busy
End Function

Public Sub ToggleVoice()
    If voiceOn Then
        voiceOn = False
        micOn = False
        Tell "Voice off. Typing stays.", 0
        Print "SWITCH voice off"
        Exit Sub
    End If
    If MicRequest() Then
        voiceOn = True
        micOn = True
        micNote = ""
        Print "SWITCH voice on"
        Tell "Voice on. Speak an order; typed orders stay the reliable way. Ship names and German digit by digit numbers are often misheard.", 0
    Else
        micNote = "Microphone not available"
        Print "SWITCH voice unavailable"
        Tell "Microphone not available: typing stays.", 0
    End If
End Sub

Public Sub CycleHint()
    hintN = (hintN + 1) Mod 3
    Tell "Language hint for the microphone: " & HintName() & ".", 0
    Print "SWITCH hint " & HintName()
End Sub

Public Sub ToggleConfirm()
    confirm = Not confirm
    If confirm Then
        Tell "Confirm on: a heard order waits in the input line, Enter runs it.", 0
        Print "SWITCH confirm on"
    Else
        Tell "Confirm off: a heard order runs at once.", 0
        Print "SWITCH confirm off"
    End If
End Sub

' Poll is called once per frame. It returns the text of a phrase when its transcription has finished, otherwise "".
Public Function Poll() As String
    Dim t As Transcript, txt As String, ok As Boolean
    If Not voiceOn Then Return ""
    micLvl = MicLevel()
    If micLvl < 0 Then micLvl = 0
    If busy Then
        tF = tF + 1
        If tF > 1800 AndAlso Not cancelled Then
            tjob.Cancel
            cancelled = True
        End If
        If Not tjob.Done Then Return ""
        busy = False
        Try
            t = tjob.Result
            txt = t.Text
            ok = True
        Catch e As RuntimeError
            If e.Number = 92 Then
                micNote = "Speech model not available"
                voiceOn = False
                micOn = False
                Tell "Speech model not available: typing stays.", 0
            ElseIf Not cancelled Then
                Tell "The speech model failed on that phrase (" & AiReason() & ").", 3
            End If
        End Try
        FreeSound clip
        If ok Then Return Trim(txt)
        Return ""
    End If
    clip = MicUtterance()
    If clip <> 0 Then
        Try
            tjob = StartTranscribe(clip, HintCode())
            busy = True
            cancelled = False
            tF = 0
        Catch e As RuntimeError
            FreeSound clip
        End Try
    End If
    Return ""
End Function
