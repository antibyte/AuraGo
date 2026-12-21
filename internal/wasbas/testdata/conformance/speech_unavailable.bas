' speech_unavailable: wb_tts without a speech model gives the defaults, error 5 for bad arguments and a caught 95.
Print NarratorWait() & " " & NarratorReady() & " " & NarratorProgress()
Print NarratorVoices() & " [" & NarratorVoice(0) & "] [" & NarratorLanguage(0) & "]"
Print Narrating() & " " & NarrationLevel()
StopNarrating
Try
    Narrate ""
    Print "no error"
Catch e As RuntimeError
    Print "empty " & e.Number
End Try
Try
    Narrate "Hello.", "", "xx"
    Print "no error"
Catch e As RuntimeError
    Print "language " & e.Number
End Try
Try
    Narrate "Willkommen an Bord.", "Nele"
    Print "no error"
Catch e As RuntimeError
    Print "narrate " & e.Number
End Try
Try
    Dim door As Integer = SpeechSound("Door open.", "Anton")
    Print "no error " & door
Catch e As RuntimeError
    Print "sound " & e.Number
End Try
Try
    Dim blank As Integer = SpeechSound("", "", "de")
    Print "no error " & blank
Catch e As RuntimeError
    Print "sound empty " & e.Number
End Try
Print Narrating() & " " & NarratorReady()
