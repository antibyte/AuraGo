' skyline.bas - what makes the skyline readable: red aviation lights that blink on the 24 towers over
' 80 m (four meshes, each a quarter second out of step with the last), neon outlines along the crowns
' and corners of the twelve tallest towers (four meshes, one per colour) and six holographic
' billboards with the glyph texture: three facing the main avenue, three facing south for the approach.
Import city

Dim lightM(3) As Integer
Dim neonM(3) As Integer
Dim blinkOn(3) As Integer
Dim used(599) As Integer
Dim master(1) As Integer
Dim glyphTex As Integer

' BoxTo adds a box to mesh m with the city's tower builder.
Sub BoxTo(m As Integer, x0 As Double, z0 As Double, x1 As Double, z1 As Double, y0 As Double, y1 As Double)
    Dim keep As Integer = cityMesh
    cityMesh = m
    Tower x0, z0, x1, z1, y0, y1
    cityMesh = keep
End Sub

' Outline adds the neon strips of tower b (0.6 m thick) to mesh m: the crown's top rim and corners and
' the rim of the roof under it; the six tallest also get four corner strips up the whole tower.
Sub Outline(m As Integer, b As Integer, rank As Integer)
    Dim cx As Double = (tX0(b) + tX1(b)) / 2
    Dim cz As Double = (tZ0(b) + tZ1(b)) / 2
    Dim hw As Double = (tX1(b) - tX0(b)) * 0.3
    Dim hd As Double = (tZ1(b) - tZ0(b)) * 0.3
    Dim h As Double = tH(b)
    Dim top As Double = h * 1.22
    BoxTo m, cx - hw, cz - hd, cx + hw, cz - hd + 0.6, top - 0.6, top
    BoxTo m, cx - hw, cz + hd - 0.6, cx + hw, cz + hd, top - 0.6, top
    BoxTo m, cx - hw, cz - hd, cx - hw + 0.6, cz + hd, top - 0.6, top
    BoxTo m, cx + hw - 0.6, cz - hd, cx + hw, cz + hd, top - 0.6, top
    BoxTo m, cx - hw, cz - hd, cx - hw + 0.6, cz - hd + 0.6, h, top
    BoxTo m, cx + hw - 0.6, cz - hd, cx + hw, cz - hd + 0.6, h, top
    BoxTo m, cx - hw, cz + hd - 0.6, cx - hw + 0.6, cz + hd, h, top
    BoxTo m, cx + hw - 0.6, cz + hd - 0.6, cx + hw, cz + hd, h, top
    BoxTo m, tX0(b), tZ0(b), tX1(b), tZ0(b) + 0.6, h - 0.6, h
    BoxTo m, tX0(b), tZ1(b) - 0.6, tX1(b), tZ1(b), h - 0.6, h
    BoxTo m, tX0(b), tZ0(b), tX0(b) + 0.6, tZ1(b), h - 0.6, h
    BoxTo m, tX1(b) - 0.6, tZ0(b), tX1(b), tZ1(b), h - 0.6, h
    If rank < 6 Then
        BoxTo m, tX0(b) - 0.3, tZ1(b) - 0.3, tX0(b) + 0.3, tZ1(b) + 0.3, 4, h
        BoxTo m, tX1(b) - 0.3, tZ1(b) - 0.3, tX1(b) + 0.3, tZ1(b) + 0.3, 4, h
        BoxTo m, tX0(b) - 0.3, tZ0(b) - 0.3, tX0(b) + 0.3, tZ0(b) + 0.3, 4, h
        BoxTo m, tX1(b) - 0.3, tZ0(b) - 0.3, tX1(b) + 0.3, tZ0(b) + 0.3, 4, h
    End If
End Sub

' Tallest returns the tallest tower not used yet and marks it used: with avenue = 1 only a tower beside
' the main avenue, with -1 only one that is not, with 0 any.
Function Tallest(avenue As Integer) As Integer
    Dim b, best As Integer
    Dim ok As Boolean
    best = -1
    For b = 0 To buildings - 1
        ok = avenue = 0 OrElse (avenue = 1 AndAlso NearAvenue(b)) OrElse (avenue = -1 AndAlso Not NearAvenue(b))
        If used(b) = 0 AndAlso ok Then
            If best < 0 OrElse tH(b) > tH(best) Then best = b
        End If
    Next
    used(best) = 1
    Return best
End Function

' Billboard hangs a glowing glyph panel of neon colour g on tower b, 0.25 m off the facade: on the wall
' that faces the avenue (side 0) or on the south wall (side 1), w wide and ht tall around height y. The
' first panel of a colour carries the paint, the others are copies. Glow 4 on cyan is luminance 2.57
' and 5 on magenta 1.35, so a panel never passes 2.6.
Sub Billboard(g As Integer, b As Integer, side As Integer, w As Double, ht As Double, y As Double)
    Dim e As Integer
    If master(g) = 0 Then
        e = CreateCube()
        EntityTexture e, glyphTex
        EntityTexture e, glyphTex, "emissive"
        EntityEmissive e, NeonCol(g), NeonGlow(g)
        EntityPBR e, 0.2, 0.4
        master(g) = e
    Else
        e = CopyEntity(master(g))
    End If
    If side = 1 Then
        ScaleEntity e, w, ht, 0.3
        PositionEntity e, (tX0(b) + tX1(b)) / 2, y, tZ1(b) + 0.25
    ElseIf tX1(b) < 0 Then
        ScaleEntity e, 0.3, ht, w
        PositionEntity e, tX1(b) + 0.25, y, (tZ0(b) + tZ1(b)) / 2
    Else
        ScaleEntity e, 0.3, ht, w
        PositionEntity e, tX0(b) - 0.25, y, (tZ0(b) + tZ1(b)) / 2
    End If
End Sub

' BuildSkyline makes the aviation lights, the neon outlines and the billboards.
Public Sub BuildSkyline()
    Dim b, g, n, k As Integer
    Dim cx, cz, top, w As Double
    glyphTex = MakeGlyphs()
    For g = 0 To 3
        lightM(g) = CreateMesh()
        neonM(g) = CreateMesh()
        blinkOn(g) = -1
    Next
    For b = 0 To buildings - 1
        If tH(b) > 80 Then
            cx = (tX0(b) + tX1(b)) / 2
            cz = (tZ0(b) + tZ1(b)) / 2
            top = tH(b) * 1.22
            BoxTo lightM(n Mod 4), cx - 0.7, cz - 0.7, cx + 0.7, cz + 0.7, top, top + 1.4
            n += 1
        End If
    Next
    For k = 0 To 11
        Outline neonM(k Mod 4), Tallest(0), k
    Next
    For g = 0 To 3
        EntityColor neonM(g), NeonCol(g)
        EntityEmissive neonM(g), NeonCol(g), NeonGlow(g)
        EntityColor lightM(g), RGB(120, 10, 10)
    Next
    For b = 0 To buildings - 1
        used(b) = 0
    Next
    For k = 0 To 2
        b = Tallest(1)
        w = Min(14.0, (tZ1(b) - tZ0(b)) * 0.85)
        Billboard 1 - k Mod 2, b, 0, w, 30, tH(b) * 0.55
    Next
    For k = 0 To 2
        b = Tallest(-1)
        w = Min(18.0, (tX1(b) - tX0(b)) * 0.9)
        Billboard k Mod 2, b, 1, w, 36, tH(b) * 0.8
    Next
End Sub

' UpdateSkyline blinks the aviation lights once a second, each mesh a quarter second after the last
' (the mesh changes only when its state does).
Public Sub UpdateSkyline(st As Double)
    Dim g, isOn As Integer
    For g = 0 To 3
        isOn = CInt(Int(st * 2 + g * 0.5)) Mod 2
        If isOn <> blinkOn(g) Then
            blinkOn(g) = isOn
            EntityEmissive lightM(g), RGB(255, 24, 24), 6 * isOn
        End If
    Next
End Sub
