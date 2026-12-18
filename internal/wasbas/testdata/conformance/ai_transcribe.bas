' Transcribe against scripted answers: fields and Trim, a job, silence, refused starts and an engine error.
Dim snd As Integer = LoadSound("assets/ai_transcribe.wav")
Dim t As Transcript = Transcribe(snd)
Print "[" & t.Text & "] [" & t.Language & "] " & t.Words.Count
Dim i As Integer
For i = 0 To t.Words.Count - 1
    Print "[" & t.Words.Item(i).Text & "] " & t.Words.Item(i).Start & " " & t.Words.Item(i).Finish & " " & t.Words.Item(i).Probability
Next
Print "conf " & AiConfidence() & " [" & AiReason() & "]"

Dim j As Job(Of Transcript) = StartTranscribe(snd, " DE ", "Zira")
j.Wait()
Print j.Done & " " & j.Result.Text & " " & j.Result.Words.Count

t = Transcribe(snd)
Print "[" & t.Text & "] " & t.Words.Count & " conf " & AiConfidence()

Try
    t = Transcribe(snd, "xx")
    Print "no error"
Catch e As RuntimeError
    Print "language " & e.Number
End Try
Try
    t = Transcribe(0)
    Print "no error"
Catch e As RuntimeError
    Print "handle " & e.Number
End Try
Try
    t = Transcribe(snd, "", String(4001, "k"))
    Print "no error"
Catch e As RuntimeError
    Print "keywords " & e.Number
End Try
Try
    t = Transcribe(snd)
    Print "no error"
Catch e As RuntimeError
    Print "caught " & e.Number & " " & AiReason() & " " & AiConfidence()
End Try
Dim emoji As String
For i = 1 To 2000
    emoji = emoji & "😀"
Next
t = Transcribe(snd, "", emoji)
Print "2000 emoji = " & Len(emoji) & " units: [" & t.Text & "]"
Try
    t = Transcribe(snd, "", emoji & "😀")
    Print "no error"
Catch e As RuntimeError
    Print "2001 emoji " & e.Number
End Try
Try
    t = Transcribe(snd, "", "a" & Chr(0) & "b")
    Print "no error"
Catch e As RuntimeError
    Print "NUL " & e.Number
End Try
