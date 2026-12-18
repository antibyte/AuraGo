' Decoder edges: out-of-range and reversed boxes, odd and nested masks, missing fields and answers of the wrong shape give plain data, never an error.
Dim img As Integer = CreateImage(600, 300)
Dim snd As Integer = LoadSound("assets/ai_decode_edges.wav")
Dim sc As Scene = Describe(img)
Dim i As Integer
Dim o As SceneObject
For i = 0 To sc.Objects.Count - 1
    o = sc.Objects.Item(i)
    Print i & " [" & o.Name & "] " & o.X & " " & o.Y & " " & o.Width & " " & o.Height & " " & o.Score & " " & (UBound(o.Outline) + 1)
Next
For i = 0 To sc.Texts.Count - 1
    Print "t" & i & " [" & sc.Texts.Item(i).Text & "] " & sc.Texts.Item(i).Width & " " & sc.Texts.Item(i).Score
Next
Print "[" & sc.Background & "] [" & sc.Style & "] " & AiConfidence()
For i = 1 To 7
    sc = Describe(img)
    Print "shape " & i & ": " & sc.Objects.Count & " " & sc.Texts.Count & " [" & sc.Background & "] " & AiConfidence()
Next
Dim t As Transcript = Transcribe(snd)
Print "[" & t.Text & "] [" & t.Language & "] " & t.Words.Count & " " & AiConfidence()
For i = 0 To t.Words.Count - 1
    Print i & " [" & t.Words.Item(i).Text & "] " & t.Words.Item(i).Start & " " & t.Words.Item(i).Finish & " " & t.Words.Item(i).Probability
Next
For i = 1 To 5
    t = Transcribe(snd)
    Print "shape " & i & ": [" & t.Text & "] " & t.Words.Count
Next
