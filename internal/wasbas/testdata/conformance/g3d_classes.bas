' g3d_classes: the prelude classes Entity, Mesh, Camera3D, Light, Material and Texture of g3d.bas on the 3D model
Sub P(t As String, v As Double)
    Print t & " " & CLng(v * 1000)
End Sub
Dim cam As New Camera3D(75)
cam.Range(0.1, 500)
cam.Zoom(50)
cam.Position(0, 2, 6)
Dim box As Mesh = Mesh.Cube()
box.Position(1, 0, 0)
box.Rotate(0, 90, 0)
box.Forward(2)
P "box x", box.X
P "box yaw", box.Yaw
Dim hub As New Entity(CreatePivot())
hub.Position(10, 0, 0)
box.Parent(hub, False)
P "world x", box.WorldX()
P "distance", box.DistanceTo(hub)
box.Parent(Nothing)
P "kept x", box.X
Dim sun As New Light("directional")
sun.Tint(&HFFEECC, 2)
sun.CastShadows()
sun.Face(0, -1, -1)
P "sun pitch", sun.Pitch
Dim mat As New Material()
mat.Color = &H3366FF
mat.Roughness = 0.25
mat.ApplyTo(box)
Dim tex As Texture = Texture.FromImage(CreateImage(2, 2))
tex.Repeat(4, 4)
mat.Map = tex
mat.ApplyTo(box)
Print "handles " & cam.Handle & " " & box.Handle & " " & hub.Handle & " " & sun.Handle & " " & tex.Handle
Dim tri As Mesh = Mesh.Build()
Print "vertices " & tri.Vertex(0, 0, 0) & " " & tri.Vertex(1, 0, 0) & " " & tri.Vertex(0, 1, 0)
tri.Triangle(0, 1, 2)
Dim twin As Mesh = box.Copy()
P "twin x", twin.X
P "twin yaw", twin.Yaw
Dim wheel As Entity = box.Child("wheel")
Print "child " & wheel.Handle
box.Body("dynamic", "box", 3)
box.Velocity(0, 4.5, 0)
box.Push(0, 1, 0)
P "vy", box.VY
If box.Sleeping Then Print "sleeping" Else Print "awake"
Try
    hub.Body("dynamic", "box")
Catch e As RuntimeError
    Print "pivot body " & e.Number
End Try
twin.Free()
Try
    twin.Show()
Catch e As RuntimeError
    Print "freed " & e.Number
End Try
tex.Free()
Try
    mat.ApplyTo(box)
Catch e As RuntimeError
    Print "freed texture " & e.Number
End Try
Print "pick " & cam.Pick(320, 180)
cam.Render()
cam.Listen()
