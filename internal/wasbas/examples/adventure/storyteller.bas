' The Lighthouse - narration, subtitles and the three instruments
' ----------------------------------------------------------------------------
' The story remains readable even when the browser has no local English voice.
Const WRAPAT = 76
Dim narrator As Boolean

' Wrap prints text in lines of at most WRAPAT characters, broken at spaces.
Public Sub Wrap(text As String)
    If narrator Then
        StopSpeech
        Speak text, "en-GB", 0.94, 0.88, 0.9
    End If
    Dim rest As String = text
    Dim cut As Integer
    Do While Len(rest) > WRAPAT
        cut = WRAPAT + 1
        Do While Mid(rest, cut, 1) <> " "
            cut -= 1
        Loop
        Print Left(rest, cut - 1)
        rest = Mid(rest, cut + 1)
    Loop
    Print rest
End Sub

Public Function ToggleVoice() As Boolean
    narrator = Not narrator
    StopSpeech
    If narrator Then
        Print "Narration on when a local voice is available."
    Else
        Print "Narration off."
    End If
    Return narrator
End Function

Public Sub ShowHelp()
    Print "Walk with N, S, E, W, U, D or GO NORTH. Verbs: LOOK, TAKE, DROP,"
    Print "INVENTORY (I), EXAMINE (X), READ, OPEN, LIGHT, HELP and QUIT."
    Print "Type VOICE to toggle the storyteller. Room text is always visible."
End Sub

Public Sub StartStory()
    Cls
    Color 14
    Print "THE LIGHTHOUSE"
    Color 8
    Print "A storm is coming in. Type HELP for commands or VOICE for narration."
    Color 7
    SynthPatch 1, "noise"
    SynthFilter 1, "lowpass", 920, 0.65
    SynthEnvelope 1, 630, 400, 0.65, 1100
    SynthPatch 2, "mallet"
    SynthEffect 2, "reverb", 0.45
    SynthPatch 3, "brass"
    SynthFilter 3, "lowpass", 810, 0.72
    SynthEnvelope 3, 135, 250, 0.7, 480
    SynthEffect 3, "reverb", 0.6
End Sub
