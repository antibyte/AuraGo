' g3d_handles: entity and texture handle counters, FreeEntity and ClearWorld, and the errors 5, 7 and 9 of the 3D rows
Dim a As Integer = CreatePivot()
Dim b As Integer = CreateCube()
Dim c As Integer = CreateSphere(12)
Print "made " & a & " " & b & " " & c
FreeEntity b
Dim d As Integer = CreateCamera()
Print "after free " & d
EntityParent c, a
FreeEntity a
Try
    ShowEntity c
Catch e As RuntimeError
    Print "child freed " & e.Number
End Try
Dim w As Integer = FindChild(d, "lens")
Print "child " & w & " copy " & CopyEntity(w)
ClearWorld
Dim f As Integer = CreatePivot()
Print "after clear " & f
Try
    RenderWorld
Catch e As RuntimeError
    Print "no camera " & e.Number
End Try
Try
    EntityParent f, f
Catch e As RuntimeError
    Print "cycle " & e.Number
End Try
Try
    Print CreateSphere(2)
Catch e As RuntimeError
    Print "segments " & e.Number
End Try
Dim m As Integer = CreateMesh()
Print "vertices " & AddVertex(m, 0, 0, 0) & " " & AddVertex(m, 1, 0, 0) & " " & AddVertex(m, 0, 1, 0)
AddTriangle m, 0, 1, 2
Try
    AddTriangle m, 0, 1, 3
Catch e As RuntimeError
    Print "vertex index " & e.Number
End Try
Dim img As Integer = CreateImage(1, 1)
Dim t As Integer
Dim i As Integer
Try
    For i = 1 To 1025
        t = CreateTexture(img)
    Next
Catch e As RuntimeError
    Print "textures " & t & " " & e.Number
End Try
FreeTexture t
Print "next texture " & CreateTexture(img)
Try
    FreeTexture t
Catch e As RuntimeError
    Print "freed texture " & e.Number
End Try
ClearWorld
Print "cleared " & CreateTexture(img) & " " & CreatePivot()
