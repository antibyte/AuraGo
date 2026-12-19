' help.bas - the help page: what the screens show, where the prepared subtitles come from, and the honest limits that
' the probe measured (7 of 7 languages found, median word error 18 %, worst clip 29 %, no live transcription).
Import Clips
Import Panel

' DrawHelp covers the picture with the help page.
Public Sub DrawHelp()
    Dim t(21) As String, i As Integer, y As Integer = 44, ink As Integer
    t(0) = "Seven short readings, one per language, from public-domain LibriVox recordings."
    t(1) = "The word that is sounding glows. Below, the timeline shows the sound wave, the"
    t(2) = "prepared words and, after T, the words the AI model heard."
    t(3) = "WHERE THE SUBTITLES COME FROM"
    t(4) = "The prepared subtitles were made with the same speech model and matched to the"
    t(5) = "printed text; word times near long pauses were corrected from the sound level."
    t(6) = "So the AI track lands close to them by construction. Compare shows how close:"
    t(7) = "word match is 100 minus the word error rate, plus up to four differing words."
    t(8) = "WHAT TO EXPECT"
    t(9) = "In the probe the model found the language of all 7 clips. The median word error"
    t(10) = "was 18 % and the worst clip (Polish) 29 %. Old spellings and glued words count"
    t(11) = "as differences, and a few words were really misheard. Real voices, noise and"
    t(12) = "accents can be misheard more often. One clip took 0.8 to 1.6 s in the probe."
    t(13) = "Speech is transcribed after you record it, not live. The Spanish sentence is not"
    t(14) = "checked against a printed edition."
    t(15) = "WITHOUT THE MODEL OR A MICROPHONE"
    t(16) = "The prepared subtitles and the timeline always work. T, A and M then say that the"
    t(17) = "model is missing, and R says that there is no microphone."
    t(18) = "KEYS"
    t(19) = "UP/DOWN clip   SPACE play from the start / stop   LEFT/RIGHT previous / next word"
    t(20) = "T transcribe this clip   A all clips   R record yourself (6 s)   L language hint for R"
    t(21) = "M measure (prints to the output)   H closes this page"
    SetAlpha 0.86
    Rect 0, 0, 960, 540, &H000000
    SetAlpha 1
    Plate 50, 8, 860, 524, &H7A8AD0
    Say 74, 18, "SUBTITLE STUDIO", &HFFFFFF, 20
    For i = 0 To 21
        If i = 3 OrElse i = 8 OrElse i = 15 OrElse i = 18 Then
            y = y + 8
            ink = &HFFD070
        ElseIf i >= 19 Then
            ink = &H9AE8FF
        Else
            ink = &HEEF2FF
        End If
        Say 74, y + 14, t(i), ink, 15
        y = y + 19
    Next
    Say 74, 512, "Press any key to close.", &H9AA6D0, 15
End Sub
