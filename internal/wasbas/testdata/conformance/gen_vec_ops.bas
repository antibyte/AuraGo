' gen_vec_ops: Vec2 and Vec3 values with every member and operator, and List lookups through their Operator =
Dim a As Vec2 = Vec2(3, 4)
Dim b As Vec2 = Vec2(1, -2)
Dim s As Vec2 = a + b
Dim d As Vec2 = a - b
Dim n As Vec2 = -a
Print s.X & "," & s.Y & " " & d.X & "," & d.Y & " " & n.X & "," & n.Y
Dim m As Vec2 = a * 2
Dim m2 As Vec2 = 0.5 * a
Dim q As Vec2 = a / 4
Print m.X & "," & m.Y & " " & m2.X & "," & m2.Y & " " & q.X & "," & q.Y
Print a.Length() & " " & a.Dot(b) & " " & (a = Vec2(3, 4)) & " " & (a <> b) & " " & (a = b)
Dim up As Vec2 = Vec2(0, 5)
up = up.Normalized()
Dim z As Vec2 = Vec2(0, 0)
z = z.Normalized()
Print up.X & "," & up.Y & " " & z.X & "," & z.Y & " " & z.Length()
Dim i3 As Vec3 = Vec3(1, 2, 3)
Dim j3 As Vec3 = Vec3(4, 5, 6)
Dim k3 As Vec3 = i3.Cross(j3)
Dim w3 As Vec3 = Vec3(2, 3, 6)
Print k3.X & "," & k3.Y & "," & k3.Z & " " & w3.Length() & " " & i3.Dot(j3) & " " & w3.Dot(w3)
Dim v3 As Vec3 = (i3 + j3) * 3 - k3
Dim h3 As Vec3 = 2 * (v3 / 4)
Dim n3 As Vec3 = -k3
Print v3.X & "," & v3.Y & "," & v3.Z & " " & h3.X & "," & h3.Y & "," & h3.Z & " " & n3.X & "," & n3.Y & "," & n3.Z
Dim u3 As Vec3 = Vec3(0, 0, 5)
u3 = u3.Normalized()
Print u3.X & "," & u3.Y & "," & u3.Z & " " & (v3 = Vec3(18, 15, 30)) & " " & (v3 <> h3)
Dim pts As New List(Of Vec2)
pts.Add(a)
pts.Add(b)
pts.Add(Vec2(3, 4))
Print pts.IndexOf(Vec2(1, -2)) & " " & pts.Contains(Vec2(4, 3)) & " " & pts.Remove(Vec2(3, 4)) & " " & pts.Count & " " & pts.IndexOf(a)
a.X = 7
Print pts(1).X & " " & a.X
