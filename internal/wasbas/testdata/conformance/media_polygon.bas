' Polygons: filled and outline, short lists, a lower bound of 1 and the 4096 point limit.
Screen 64, 48
Dim sq(3) As Vec2
sq(0) = Vec2(2, 2)
sq(1) = Vec2(30, 2)
sq(2) = Vec2(30, 20)
sq(3) = Vec2(2, 20)
FillPolygon sq, &HFF0000
Polygon sq, &HFFFFFF
Print "square done"
Dim two(1) As Vec2
two(0) = Vec2(1, 1)
two(1) = Vec2(9, 9)
FillPolygon two, 255
Polygon two, 255
Print "two points done"
Dim one(1 To 3) As Vec2
one(1) = Vec2(40, 5)
one(2) = Vec2(60, 5)
one(3) = Vec2(50, 25)
FillPolygon one, &H00FF00
Polygon one, &H0000FF
Print "lower bound " & LBound(one) & " done"
Dim concave(5) As Vec2
concave(0) = Vec2(4, 40)
concave(1) = Vec2(20, 40)
concave(2) = Vec2(20, 30)
concave(3) = Vec2(12, 36)
concave(4) = Vec2(8, 30)
concave(5) = Vec2(4, 30)
FillPolygon concave, &HFFFF00
Print "concave done"
Dim big(4096) As Vec2
Dim i As Integer
For i = 0 To 4096
    big(i) = Vec2(i Mod 60, i \ 60)
Next
Try
    FillPolygon big, 1
    Print "no error"
Catch e As RuntimeError
    Print "4097 points " & e.Number
End Try
Try
    Polygon big, 1
    Print "no error"
Catch e As RuntimeError
    Print "4097 outline " & e.Number
End Try
Dim ok(4095) As Vec2
For i = 0 To 4095
    ok(i) = Vec2(i Mod 60, i \ 60)
Next
Polygon ok, 1
Print "4096 points done"
