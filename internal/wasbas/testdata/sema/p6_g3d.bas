' P6 compile-time checks of 3D string literals (P6 Part 0 section 9): WB2501 and WB6006; variables are checked at run time.
Dim e As Integer = CreateCube()
AddBody e, "dinamic", "box" ' expect: WB2501 @3:12
AddBody e, "Dynamic", "SPHERE"
Dim k As String = "dinamic"
AddBody e, k, "box"
Dim l As Integer = CreateLight("laser") ' expect: WB2501 @7:32
EntityTexture e, 0, "glow" ' expect: WB2501 @8:21
EntityTexture e, 0
Dim m As Integer = LoadMesh("assets/a.fbx") ' expect: WB6006 @10:29
Dim n As Integer = LoadMesh("assets/b.GLB")
