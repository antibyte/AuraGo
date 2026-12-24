' Headless clip queries and unknown handles match the browser's model mode.
Dim box As Mesh = Mesh.Cube()
box.PlayNamed("walk")
If Len(box.ClipName(0)) <> 0 Then Print "unexpected name"
Print box.Playing
PlayAnimation box.Handle, "Jump", -1, False
Print AnimationPlaying(box.Handle)
Try
    PlayAnimation -1, "idle"
Catch ex As RuntimeError
    If ex.Number = 5 Then Print "invalid handle"
End Try
