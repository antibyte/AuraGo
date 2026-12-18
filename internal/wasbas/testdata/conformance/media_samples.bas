' Samples: SoundSamples of a file sound (8 kHz to 16 kHz), a generated sound, and the headless microphone.
Dim snd As Integer = LoadSound("assets/media_samples.wav")
Dim s() As Single = SoundSamples(snd)
Print UBound(s) - LBound(s) + 1
Dim i As Integer
For i = 0 To 5
    Print CInt(s(i) * 32768)
Next
Print CInt(s(38) * 32768) & " " & CInt(s(39) * 32768)
Dim gen As Integer = Bfxr("coin")
Try
    s = SoundSamples(gen)
    Print "no error"
Catch e As RuntimeError
    Print "generated " & e.Number
End Try
Try
    s = SoundSamples(9999)
    Print "no error"
Catch e As RuntimeError
    Print "bad handle " & e.Number
End Try
Print MicRequest() & " " & MicOn()
Print MicRecord(1) & " " & MicStop() & " " & MicUtterance()
Dim m() As Single = MicSamples(4)
Print UBound(m) - LBound(m) + 1 & " " & m(0) & " " & m(1) & " " & m(2) & " " & m(3)
Try
    Print MicRecord(0)
Catch e As RuntimeError
    Print "record " & e.Number
End Try
Try
    m = MicSamples(0)
    Print "no error"
Catch e As RuntimeError
    Print "samples " & e.Number
End Try
Try
    m = MicSamples(16001)
    Print "no error"
Catch e As RuntimeError
    Print "samples " & e.Number
End Try
m = MicSamples(16000)
Print UBound(m) + 1
