' city.bas - the city: 576 towers in one built mesh (CreateMesh, AddVertex, AddTriangle) that wears a
' 128 x 128 SetPixel window texture as colour and emissive map, wet streets with lane markings, neon
' blade and wall signs with a glyph texture, and 3,200 stars. All of it comes from the demo's own LCG.

Public Const BLOCK = 56
Public Const WINGLOW = 1.4
Public Dim rng As Integer = 2077
Public Dim cityMesh, stars, buildings As Integer
Dim neon() As Integer = {RGB(255, 40, 200), RGB(40, 230, 255), RGB(255, 150, 40), RGB(140, 90, 255)}
Dim neonK() As Double = {5.0, 4.0, 5.0, 7.0}
Public Dim tX0(599) As Double
Public Dim tZ0(599) As Double
Public Dim tX1(599) As Double
Public Dim tZ1(599) As Double
Public Dim tH(599) As Double

' NextRandom is the demo's own LCG (no Rnd): 0 .. span - 1.
Public Function NextRandom(span As Integer) As Integer
    rng = rng * 1103515245 + 12345
    Return ((rng \ 65536) And 32767) Mod span
End Function

' NeonCol and NeonGlow give the four neon colours (magenta, cyan, amber, violet) and their emissive
' intensities: luminance 1.35, 2.57, 2.16 and 1.41, no channel above 7, so the hue survives ACES.
Public Function NeonCol(g As Integer) As Integer
    Return neon(g)
End Function

Public Function NeonGlow(g As Integer) As Double
    Return neonK(g)
End Function

' MakeWindows paints the facade, 256 x 256: 32 bays of 8 pixels (1.6 m) by 16 floors of 16 pixels
' (3.2 m). Each floor has a dark band and each bay a frame, a thin mullion and a window: dark blue-grey
' glass, or lit in runs along the floor (whole floors, offices, a few cool or neon runs, and scattered
' single windows), mostly warm. The image is the colour map and the emissive map.
Function MakeWindows() As Integer
    Dim img As Integer = CreateImage(256, 256)
    Dim fr, col, x, y, kind, start, runLen, runTone, tone, r, c As Integer
    Dim glass, lit As Boolean
    For fr = 0 To 15
        kind = NextRandom(100)
        start = NextRandom(32)
        runLen = 0
        runTone = 0
        If kind < 10 Then
            runLen = 32
        ElseIf kind < 24 Then
            runLen = 6 + NextRandom(14)
        ElseIf kind < 32 Then
            runLen = 5 + NextRandom(12)
            runTone = 1
        ElseIf kind < 35 Then
            runLen = 3 + NextRandom(4)
            runTone = 2
        End If
        For col = 0 To 31
            If (col - start + 32) Mod 32 < runLen Then
                lit = NextRandom(10) > 0
                tone = runTone
            Else
                r = NextRandom(100)
                lit = r < 12
                tone = 0
                If r >= 9 Then tone = 1
            End If
            If Not lit Then
                c = RGB(22 + NextRandom(5), 26 + NextRandom(5), 40 + NextRandom(6))
            ElseIf tone = 0 Then
                c = RGB(255, 196 + NextRandom(30), 130 + NextRandom(40))
            ElseIf tone = 1 Then
                c = RGB(150 + NextRandom(40), 200, 255)
            Else
                c = neon(NextRandom(4))
            End If
            For y = 0 To 15
                For x = 0 To 7
                    glass = x >= 1 AndAlso x <= 6 AndAlso y >= 3 AndAlso y <= 14
                    If Not glass Then
                        SetPixel img, col * 8 + x, fr * 16 + y, RGB(12, 13, 20)
                    ElseIf x = 3 AndAlso Not lit Then
                        SetPixel img, col * 8 + x, fr * 16 + y, RGB(42, 48, 66)
                    Else
                        SetPixel img, col * 8 + x, fr * 16 + y, c
                    End If
                Next
            Next
        Next
    Next
    Return CreateTexture(img)
End Function

' MakeStreets paints one 56 m pitch at 128 pixels: a 16 m street through the middle both ways with
' dashed centre lines and kerbs, and mid-tone pavement in the corners, where the towers stand.
Function MakeStreets() As Integer
    Dim img As Integer = CreateImage(128, 128)
    Dim x, y, g, c As Integer
    Dim sx, sy As Boolean
    For y = 0 To 127
        For x = 0 To 127
            g = NextRandom(9)
            sx = x >= 46 AndAlso x <= 81
            sy = y >= 46 AndAlso y <= 81
            If (sx AndAlso Not sy AndAlso x >= 63 AndAlso x <= 64 AndAlso y Mod 8 < 4) OrElse (sy AndAlso Not sx AndAlso y >= 63 AndAlso y <= 64 AndAlso x Mod 8 < 4) Then
                c = RGB(176, 168, 140)
            ElseIf sx OrElse sy Then
                c = RGB(74 + g, 76 + g, 86 + g)
            ElseIf x = 45 OrElse x = 82 OrElse y = 45 OrElse y = 82 Then
                c = RGB(130, 124, 116)
            Else
                c = RGB(98 + g, 90 + g, 80 + g)
            End If
            SetPixel img, x, y, c
        Next
    Next
    Return CreateTexture(img)
End Function

' MakeGlyphs paints a sign face, 32 x 64: a bright tube frame and four blocky glyphs of 5 x 7 cells on
' a dark backing. As the emissive map it lights only the tubes and glyphs.
Public Function MakeGlyphs() As Integer
    Dim img As Integer = CreateImage(32, 64)
    Dim x, y, k, r, c As Integer
    For y = 0 To 63
        For x = 0 To 31
            If x < 2 OrElse x > 29 OrElse y < 2 OrElse y > 61 Then
                SetPixel img, x, y, RGB(255, 255, 255)
            Else
                SetPixel img, x, y, RGB(18, 10, 22)
            End If
        Next
    Next
    For k = 0 To 3
        For r = 0 To 6
            For c = 0 To 4
                If NextRandom(100) < 45 Then
                    For y = 0 To 1
                        For x = 0 To 2
                            SetPixel img, 6 + c * 4 + x, 4 + k * 14 + r * 2 + y, RGB(255, 255, 255)
                        Next
                    Next
                End If
            Next
        Next
    Next
    Return CreateTexture(img)
End Function

' Wall adds the wall from (ax, az) to (bx, bz), y0 to y1, counter-clockwise seen from outside, with
' window UVs from (u0, v0) over du x dv.
Sub Wall(ax As Double, az As Double, bx As Double, bz As Double, y0 As Double, y1 As Double, u0 As Double, v0 As Double, du As Double, dv As Double)
    Dim a As Integer = AddVertex(cityMesh, ax, y0, az, u0, v0)
    Dim b As Integer = AddVertex(cityMesh, bx, y0, bz, u0 + du, v0)
    Dim c As Integer = AddVertex(cityMesh, bx, y1, bz, u0 + du, v0 + dv)
    Dim d As Integer = AddVertex(cityMesh, ax, y1, az, u0, v0 + dv)
    AddTriangle cityMesh, a, b, c
    AddTriangle cityMesh, a, c, d
End Sub

' Tower adds a box x0..x1 by z0..z1 from y0 to y1: four walls whose UVs count 3.2 m bays (16 bays a
' texture repeat) from a random bay, and a roof that samples the dark frame texel.
Public Sub Tower(x0 As Double, z0 As Double, x1 As Double, z1 As Double, y0 As Double, y1 As Double)
    Dim u0 As Double = NextRandom(16) / 16
    Dim v0 As Double = NextRandom(16) / 16
    Dim dv As Double = (y1 - y0) / 51.2
    Dim t As Double = 0.5 / 128
    Dim a, b, c, d As Integer
    Wall x0, z1, x1, z1, y0, y1, u0, v0, (x1 - x0) / 51.2, dv
    Wall x1, z1, x1, z0, y0, y1, u0, v0, (z1 - z0) / 51.2, dv
    Wall x1, z0, x0, z0, y0, y1, u0, v0, (x1 - x0) / 51.2, dv
    Wall x0, z0, x0, z1, y0, y1, u0, v0, (z1 - z0) / 51.2, dv
    a = AddVertex(cityMesh, x0, y1, z1, t, t)
    b = AddVertex(cityMesh, x1, y1, z1, t, t)
    c = AddVertex(cityMesh, x1, y1, z0, t, t)
    d = AddVertex(cityMesh, x0, y1, z0, t, t)
    AddTriangle cityMesh, a, b, c
    AddTriangle cityMesh, a, c, d
End Sub

' NearAvenue is True for a tower whose wall faces the main avenue x = 0 from at most 14 m.
Public Function NearAvenue(b As Integer) As Boolean
    Return (tX1(b) < 0 AndAlso tX1(b) > -14) OrElse (tX0(b) > 0 AndAlso tX0(b) < 14)
End Function

' Signs hangs 72 neon signs: 44 blades that stick 2.6 m out over the main avenue from the towers
' beside it, and 28 flat signs on other south walls. The first sign of each colour carries the glyph
' texture and its glow; the others are copies that share its paint.
Sub Signs()
    Dim tex As Integer = MakeGlyphs()
    Dim master(3) As Integer
    Dim s, b, g, e, tries, span As Integer
    Dim x, y As Double
    For s = 0 To 71
        g = s Mod 4
        If s < 4 Then
            e = CreateCube()
            EntityTexture e, tex
            EntityTexture e, tex, "emissive"
            EntityEmissive e, neon(g), neonK(g)
            EntityPBR e, 0.2, 0.4
            master(g) = e
        Else
            e = CopyEntity(master(g))
        End If
        b = NextRandom(buildings)
        tries = 0
        Do While s < 44 AndAlso tries < 80 AndAlso Not NearAvenue(b)
            b = NextRandom(buildings)
            tries += 1
        Loop
        span = Max(1, CInt(Min(60.0, tH(b)) - 12))
        y = 8 + NextRandom(span)
        If s < 44 Then
            x = tX0(b) - 1.35
            If tX1(b) < 0 Then x = tX1(b) + 1.35
            ScaleEntity e, 2.6, 9, 0.4
            PositionEntity e, x, y + 4.5, tZ0(b) + 1.5 + NextRandom(Max(1, CInt(tZ1(b) - tZ0(b)) - 3))
        Else
            ScaleEntity e, 6, 2.6, 0.3
            PositionEntity e, (tX0(b) + tX1(b)) / 2, y + 1.3, tZ1(b) + 0.2
        End If
    Next
End Sub

' MakeStars puts 3,200 stars on a half-dome of 300 m at least 30 degrees up (cube rejection and Sqr);
' main moves the cloud with the camera so the stars stay at the sky's distance but within the haze.
Sub MakeStars()
    Dim n, b As Integer
    Dim x, y, z, r As Double
    stars = CreatePoints(2)
    Do While n < 3200
        x = NextRandom(2001) / 1000 - 1
        y = NextRandom(1001) / 1000
        z = NextRandom(2001) / 1000 - 1
        r = x * x + y * y + z * z
        If r <= 1 AndAlso r > 0.04 AndAlso y * y >= 0.25 * r Then
            r = 300 / Sqr(r)
            b = 120 + NextRandom(136)
            AddPoint stars, x * r, y * r, z * r, RGB(b - NextRandom(40), b - NextRandom(30), b)
            n += 1
        End If
    Loop
End Sub

' BuildCity lays 12 x 12 blocks of 40 m on a 56 m pitch with four towers each (footprints 8-18 m,
' about 30 m tall at the edge and up to 180 m in the centre, a crown on the tall ones), then the
' streets, the signs and the stars.
Public Sub BuildCity()
    Dim i, j, k, e, tex As Integer
    Dim cx, cz, hw, hd, h, c As Double
    cityMesh = CreateMesh()
    buildings = 0
    For i = 0 To 11
        For j = 0 To 11
            For k = 0 To 3
                cx = (i - 5.5) * BLOCK + (k Mod 2) * 20 - 10
                cz = (j - 5.5) * BLOCK + (k \ 2) * 20 - 10
                c = Max(0.0, 1 - Sqr(cx * cx + cz * cz) / 330)
                hw = 4 + NextRandom(51) / 10
                hd = 4 + NextRandom(51) / 10
                h = 12 + NextRandom(1001) / 1000 * (20 + 150 * c * c)
                Tower cx - hw, cz - hd, cx + hw, cz + hd, 0, h
                If h > 80 Then Tower cx - hw * 0.6, cz - hd * 0.6, cx + hw * 0.6, cz + hd * 0.6, h, h * 1.22
                tX0(buildings) = cx - hw
                tZ0(buildings) = cz - hd
                tX1(buildings) = cx + hw
                tZ1(buildings) = cz + hd
                tH(buildings) = h
                buildings += 1
            Next
        Next
    Next
    tex = MakeWindows()
    EntityTexture cityMesh, tex
    EntityTexture cityMesh, tex, "emissive"
    EntityEmissive cityMesh, RGB(255, 255, 255), WINGLOW
    EntityPBR cityMesh, 0.3, 0.55
    e = CreatePlane()
    ScaleEntity e, 1400, 1, 1400
    tex = MakeStreets()
    TextureRepeat tex, 25, 25
    EntityTexture e, tex
    EntityPBR e, 0.6, 0.15
    e = CreatePlane()
    ScaleEntity e, 8000, 1, 8000
    PositionEntity e, 0, -0.4, 0
    EntityColor e, RGB(8, 5, 14)
    EntityPBR e, 0, 1
    Signs
    MakeStars
End Sub
