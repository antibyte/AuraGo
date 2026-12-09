' gen_vec_motion: Vec2 operators move bodies kept in Lists, with bounces, a sort by X and the vector helpers
Function Fmt(w As Vec2) As String
    Return w.X & "," & w.Y
End Function
Dim place As New List(Of Vec2)
Dim speed As New List(Of Vec2)
place.Add(Vec2(0, 0))
speed.Add(Vec2(1, 1))
place.Add(Vec2(4, 0))
speed.Add(Vec2(1, 2))
place.Add(Vec2(2, 3))
speed.Add(Vec2(0.75, 0))
Dim gravity As Vec2 = Vec2(0, -0.5)
Dim bounces As Integer
Dim tick As Integer
Dim i As Integer
Dim p As Vec2
Dim v As Vec2
For tick = 1 To 4
    For i = 0 To place.Count - 1
        v = speed(i) + gravity
        p = place(i) + v
        If p.Y < 0 Then
            p.Y = 0
            v = Vec2(v.X, -v.Y)
            bounces += 1
        End If
        place(i) = p
        speed(i) = v
    Next
Next
Print "places " & Fmt(place(0)) & " " & Fmt(place(1)) & " " & Fmt(place(2))
Dim total As Vec2
For Each pv As Vec2 In place
    total += pv
Next
Print "sum " & Fmt(total) & " quarter " & Fmt(total / 4)
Dim best As Integer
Dim bestLen As Double
For i = 0 To speed.Count - 1
    v = speed(i)
    If v.Length() > bestLen Then
        best = i
        bestLen = v.Length()
    End If
Next
Print "fastest " & best & ", bounced " & bounces & ", rest " & Fmt(speed(1))
place.Sort(Function(a, b) Sgn(a.X - b.X))
Dim xs As String
For Each q As Vec2 In place
    xs &= " " & q.X
Next
Print "by x" & xs
Dim trip As Vec2 = Vec2(3, 4)
Dim unit As Vec2 = trip.Normalized()
Dim zero As Vec2
Dim still As Vec2 = zero.Normalized()
Print "trip len " & trip.Length() & " unit " & Fmt(unit) & " twice " & Fmt(2 * unit) & " dot " & trip.Dot(Vec2(2, -1))
Print "neg " & Fmt(-trip) & " diff " & Fmt(trip - Vec2(1, 1)) & " " & (trip = Vec2(3, 4)) & " " & (trip <> unit) & " still " & still.Length()
