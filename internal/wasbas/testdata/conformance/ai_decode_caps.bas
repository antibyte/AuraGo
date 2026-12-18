' Decoder caps: 256 objects, 256 texts, 1024 words and 4096 outline points are kept; the rest of a longer answer is ignored.
Dim img As Integer = CreateImage(600, 300)
Dim snd As Integer = LoadSound("assets/ai_decode_caps.wav")
Dim sc As Scene = Describe(img)
Print sc.Objects.Count & " " & sc.Texts.Count
Dim i As Integer
For i = 0 To 3
    Print i & " " & sc.Objects.Item(i).Name & " " & (UBound(sc.Objects.Item(i).Outline) + 1)
Next
Dim p As Vec2 = sc.Objects.Item(1).Outline(4095)
Print "last point " & p.X & " " & p.Y
Print sc.Objects.Item(255).Name & " " & sc.Objects.Item(255).Width & " " & sc.Texts.Item(255).Text & " " & sc.Texts.Item(255).X
Print "conf " & AiConfidence()
Dim t As Transcript = Transcribe(snd)
Print t.Words.Count & " " & Len(t.Text) & " [" & t.Words.Item(1023).Text & "] " & t.Words.Item(1023).Start & " conf " & AiConfidence()
