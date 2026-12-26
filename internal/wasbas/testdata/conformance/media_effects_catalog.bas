' Exercise the 50 screen and 30 world presets through both catalogue functions.
Screen 320, 180
Dim cam As Integer = CreateCamera(60)
For i As Integer = 1 To 30
    Dim a As String = EffectName2D(i)
    Dim b As String = EffectName3D(i)
    Print a & " " & b
    Effect2D a, 160, 90, 50, 0.4, -1, 0.25
    Effect3D b, 0, 0, 0, 1, 0.4, -1, 0.25
    RenderWorld cam
Next
Effect2D "FiRe", 40, 50
Effect3D "magic spell cast", 0, 0, 0
Print "[" & EffectName2D(0) & EffectName3D(31) & "]"
Try
    Effect2D "reactor", 0, 0
Catch e As RuntimeError
    Print "name " & e.Number & " " & e.Line
End Try
Try
    Effect3D "smoke", 0, 0, 0, 0
Catch e As RuntimeError
    Print "size " & e.Number & " " & e.Line
End Try
Try
    Effect2D "fire", 0, 0, 30, 0, -1, 4.1
Catch e As RuntimeError
    Print "density " & e.Number & " " & e.Line
End Try
Try
    Effect3D "lightning", 0, 0, 0, 1, -2
Catch e As RuntimeError
    Print "age " & e.Number & " " & e.Line
End Try
Print "done"
For i As Integer = 31 To 50
    Print EffectName2D(i)
    Effect2D EffectName2D(i), 160, 90, 50, 0.4
Next
Print "[" & EffectName2D(51) & "]"
Try
    Effect3D "swirl", 0, 0, 0
Catch e As RuntimeError
    Print "screen only " & e.Number
End Try
