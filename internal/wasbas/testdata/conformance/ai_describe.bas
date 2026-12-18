' Describe against scripted answers: box and outline arithmetic of the 0 to 1000 grid, parts, language and refused starts.
Dim img As Integer = CreateImage(600, 300)
Dim px(299, 599) As Integer
Dim i As Integer
Dim k As Integer
For k = 0 To 299
    For i = 0 To 599
        px(k, i) = &HFF0000 + ((i + k) Mod 256)
    Next
Next
SetImagePixels img, px
Dim sc As Scene = Describe(img)
Print sc.Objects.Count & " " & sc.Texts.Count
Dim o As SceneObject
Dim p As Vec2
For i = 0 To sc.Objects.Count - 1
    o = sc.Objects.Item(i)
    p = o.Outline(0)
    Print o.Name & " " & o.X & " " & o.Y & " " & o.Width & " " & o.Height & " score " & o.Score & " [" & o.Color & "]"
    Print "  outline " & (UBound(o.Outline) + 1) & " first " & p.X & " " & p.Y
Next
p = sc.Objects.Item(1).Outline(2)
Print "last of table " & p.X & " " & p.Y
Dim tx As SceneText = sc.Texts.Item(0)
Print tx.Text & " " & tx.X & " " & tx.Y & " " & tx.Width & " " & tx.Height & " score " & tx.Score
Print "[" & sc.Background & "] [" & sc.Style & "]"
Print "conf " & AiConfidence() & " [" & AiReason() & "]"

sc = Describe(img, "objects")
o = sc.Objects.Item(0)
Print o.Name & " " & o.X & " " & o.Y & " " & o.Width & " " & o.Height & " [" & o.Color & "] " & sc.Texts.Count & " [" & sc.Background & "]"
Print "no mask " & UBound(o.Outline)

Dim j As Job(Of Scene) = StartDescribe(img, "objects,text,scene", "de")
j.Wait()
Print j.Done & " " & j.Result.Objects.Count & " [" & j.Result.Background & "] [" & j.Result.Style & "] conf " & AiConfidence()

Try
    sc = Describe(img, "faces")
    Print "no error"
Catch e As RuntimeError
    Print "faces " & e.Number
End Try
Try
    sc = Describe(img, "")
    Print "no error"
Catch e As RuntimeError
    Print "empty " & e.Number
End Try
Try
    sc = Describe(img, "objects,objects")
    Print "no error"
Catch e As RuntimeError
    Print "repeat " & e.Number
End Try
Try
    sc = Describe(img, "objects", "xx")
    Print "no error"
Catch e As RuntimeError
    Print "language " & e.Number
End Try
Try
    sc = Describe(9999)
    Print "no error"
Catch e As RuntimeError
    Print "handle " & e.Number
End Try

sc = Describe(CamImage())
o = sc.Objects.Item(0)
Print "cam " & o.Name & " " & o.X & " " & o.Y & " " & o.Width & " " & o.Height & " " & sc.Texts.Count
