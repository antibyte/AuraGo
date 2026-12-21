' stage.bas - the theatre: dark lacquered proscenium with gilded trim and a scalloped velvet pelmet, a plank floor, the
' side flats, the footlight bulbs and prompter hood, the heavy curtains of 24 folds a side, and the painted backdrop.
Import util

Public Const NFOLD = 24
Public Dim bulbs(12) As Integer
Public Dim backdrop, moonE As Integer
Dim curL(NFOLD - 1) As Integer
Dim curR(NFOLD - 1) As Integer
Dim zw(2 * NFOLD - 1) As Double
Dim lastOpen As Double = -1
Dim lastFoot As Double = -1
Dim lacquer As Integer = RGB(30, 19, 17)
Dim gold As Integer = RGB(232, 176, 74)
Dim velvet As Integer = RGB(128, 14, 26)

' Gilt makes a gold box or cylinder part (kind k) under parent p.
Function Gilt(k As Integer, p As Integer, x As Double, y As Double, z As Double, sx As Double, sy As Double, sz As Double) As Integer
    Dim e As Integer = Mk(k, p, x, y, z, sx, sy, sz, gold, 0.9, 0.42)
    Tiny e
    Return e
End Function

' BuildFloor lays 18 planks of five brown tones over a dark slab; the lacquer gives the floor its sheen.
Sub BuildFloor()
    Dim i As Integer
    Dim e As Integer = Mk(KCUBE, 0, 0, -0.2, -0.55, 9.6, 0.2, 7.8, RGB(8, 6, 5), 0, 1)
    EntityShadow e, False, True
    For i = 0 To 17
        e = Mk(KCUBE, 0, -4.25 + i * 0.5, -0.05, -0.55, 0.485, 0.1, 7.6, Mix(RGB(96, 58, 34), RGB(138, 88, 52), (NextRandom(100) / 100.0)), 0, 0.3)
        EntityShadow e, False, True
    Next
End Sub

' BuildArch makes the proscenium: two pillars, the top beam, gilded edges, the pelmet scallops and the sunburst crest.
Sub BuildArch()
    Dim i, e As Integer
    Dim sgn As Integer
    For sgn = -1 To 1 Step 2
        e = Mk(KCUBE, 0, sgn * 3.75, 2.3, 2.6, 1.1, 4.6, 0.5, lacquer, 0.15, 0.16)
        e = Mk(KCUBE, 0, sgn * 3.17, 1.65, 2.88, 0.06, 3.3, 0.05, RGB(120, 88, 40), 0.5, 0.6)
        e = Gilt(KCYL, 0, sgn * 3.62, 1.5, 2.9, 0.2, 3.0, 0.2)
        e = Gilt(KCUBE, 0, sgn * 3.62, 3.05, 2.92, 0.36, 0.1, 0.3)
        e = Gilt(KSPHERE, 0, sgn * 3.62, 3.2, 2.92, 0.26, 0.26, 0.26)
        e = Mk(KCUBE, 0, sgn * 3.62, 0.15, 2.92, 0.42, 0.3, 0.34, lacquer, 0.15, 0.2)
        e = Gilt(KCUBE, 0, sgn * 3.62, 0.32, 2.94, 0.46, 0.05, 0.36)
    Next
    e = Mk(KCUBE, 0, 0, 4.0, 2.6, 8.6, 1.0, 0.5, lacquer, 0.15, 0.16)
    e = Mk(KCUBE, 0, 0, 3.22, 2.46, 6.5, 0.58, 0.2, velvet, 0, 0.8)
    For i = 0 To 15
        e = Mk(KCYL, 0, -3.0 + i * 0.4, 2.95, 2.46, 0.54, 0.2, 0.54, velvet, 0, 0.8)
        RotateEntity e, 90, 0, 0
        e = Mk(KSPHERE, 0, -3.0 + i * 0.4, 2.63, 2.5, 0.07, 0.07, 0.07, gold, 1, 0.3)
        Tiny e
        e = Mk(KCONE, 0, -3.0 + i * 0.4, 2.55, 2.5, 0.05, 0.13, 0.05, gold, 1, 0.3)
        RotateEntity e, 180, 0, 0
        Tiny e
    Next
    e = Gilt(KSPHERE, 0, 0, 4.05, 3.0, 0.4, 0.4, 0.16)
    e = Gilt(KTORUS, 0, 0, 4.05, 3.04, 0.8, 0.8, 0.8)
    For i = 0 To 11
        e = Gilt(KCONE, 0, 0, 4.05, 3.0, 0.1, 0.4, 0.05)
        RotateEntity e, 0, 0, i * 30
        MoveEntity e, 0, 0.46, 0
    Next
End Sub

' BuildFront makes the stage front below the opening with the footlight bulbs, their cups and the prompter hood.
Sub BuildFront()
    Dim i, e As Integer
    e = Mk(KCUBE, 0, 0, -0.5, 3.3, 9.0, 1.0, 0.3, lacquer, 0.15, 0.2)
    e = Gilt(KCUBE, 0, 0, -0.03, 3.5, 9.0, 0.06, 0.1)
    e = Gilt(KCUBE, 0, 0, -0.85, 3.47, 8.6, 0.05, 0.05)
    e = Mk(KCUBE, 0, 0, 0.0, 3.25, 9.0, 0.08, 0.7, RGB(18, 12, 10), 0.1, 0.25)
    For i = 0 To 12
        e = Mk(KCYL, 0, -3.0 + i * 0.5, 0.1, 3.18, 0.2, 0.12, 0.2, RGB(150, 110, 50), 1, 0.35)
        bulbs(i) = Mk(KSPHERE, 0, -3.0 + i * 0.5, 0.2, 3.2, 0.12, 0.12, 0.12, RGB(255, 214, 150), 0, 0.3)
        Tiny bulbs(i)
    Next
    e = Mk(KSPHERE, 0, 0, 0.12, 3.2, 0.62, 0.34, 0.5, lacquer, 0.2, 0.2)
    e = Gilt(KTORUS, 0, 0, 0.1, 3.2, 0.62, 0.3, 0.5)
End Sub

' BuildWalls closes the sides and the top behind the arch so the orbit never sees past the stage.
Sub BuildWalls()
    Dim e As Integer
    e = Mk(KCUBE, 0, -4.6, 2.5, -0.8, 2.6, 6.5, 8.6, RGB(8, 6, 8), 0, 1)
    e = Mk(KCUBE, 0, 4.6, 2.5, -0.8, 2.6, 6.5, 8.6, RGB(8, 6, 8), 0, 1)
    e = Mk(KCUBE, 0, 0, 5.6, -0.8, 12, 1.2, 8.6, RGB(4, 4, 6), 0, 1)
End Sub

' BuildCurtains makes the two velvet curtains from NFOLD thin cylinders each; Curtains(open) lays them out.
Sub BuildCurtains()
    Dim i As Integer
    For i = 0 To NFOLD - 1
        curL(i) = Mk(KCYL, 0, 0, 2.0, 2.5, 0.3, 4.1, 0.3, Mix(velvet, RGB(90, 8, 18), (i Mod 3) / 3.0), 0, 0.65)
        curR(i) = Mk(KCYL, 0, 0, 2.0, 2.5, 0.3, 4.1, 0.3, Mix(velvet, RGB(90, 8, 18), (i Mod 3) / 3.0), 0, 0.65)
    Next
    For i = 0 To NFOLD - 1
        zw(i) = Sin(i * 2.1 + 0.4) * (0.5 + 0.5 * Sin(i * 0.9))
        zw(i + NFOLD) = Sin(i * 2.1 + 1.7) * (0.5 + 0.5 * Sin(i * 0.9))
    Next
    lastOpen = -1
    Curtains 0
End Sub

' Curtains lays the folds out for the opening v (0 closed, 1 drawn aside): the outer folds follow late, so the sweep
' ripples, and the folds bunch up in depth as they gather at the pillars. While moving it works every second frame.
Public Sub Curtains(v As Double)
    Dim i As Integer
    Dim q, u, x, f As Double
    If Abs(v - lastOpen) < 0.0004 Then Exit Sub
    If v > 0.0001 AndAlso v < 0.9999 AndAlso frm Mod 2 = 1 Then Exit Sub
    lastOpen = v
    For i = 0 To NFOLD - 1
        f = i * 0.35 / (NFOLD - 1.0)
        u = Clamp01(v * 1.35 - f)
        q = u * u * (3 - 2 * u)
        x = i * 0.152 * (1 - 0.9 * q)
        PositionEntity curL(i), -3.2 + x, 2.0, 2.5 + (0.06 + 0.2 * q) * zw(i)
        u = Clamp01(v * 1.35 - f - 0.1)
        q = u * u * (3 - 2 * u)
        x = i * 0.152 * (1 - 0.9 * q)
        PositionEntity curR(i), 3.2 - x, 2.0, 2.5 + (0.06 + 0.2 * q) * zw(i + NFOLD)
    Next
End Sub

' MakeSky paints the night backdrop once: a deep gradient, a moon with a halo at the upper right and far clouds
' lit from the moon. Stars are 3D points (BuildBackdrop).
Function MakeSky() As Integer
    Dim img As Integer = CreateImage(192, 108)
    Dim x, y As Integer
    Dim xx, yy, u, d, glow, cl, h, r, g, b As Double
    For y = 0 To 107
        yy = y * 4 / 3.0
        u = yy / 143.0
        For x = 0 To 191
            xx = x * 4 / 3.0
            r = 5 + 40 * u * u
            g = 8 + 52 * u * u
            b = 24 + 82 * u
            If yy > 38 AndAlso yy < 118 Then
                cl = Sin(xx * 0.045 + Sin(yy * 0.16) * 2.2) * Sin(xx * 0.021 + yy * 0.05 + 1.3) + 0.5 * Sin(xx * 0.11 + yy * 0.3)
                cl = Clamp01((cl - 0.25) * 1.4) * Clamp01((yy - 38) / 14.0) * Clamp01((118 - yy) / 22.0)
                d = Abs(xx - 205) / 256.0 + 0.1
                h = cl * (0.25 + 0.7 / (1 + 40 * d * d))
                r = r + 70 * h
                g = g + 86 * h
                b = b + 110 * h
            End If
            If xx > 150 AndAlso xx < 250 AndAlso yy < 100 Then
                d = Sqr((xx - 205) * (xx - 205) + (yy - 34) * (yy - 34))
                glow = 1 / (1 + (d / 16.0) * (d / 16.0))
                r = r + 120 * glow
                g = g + 140 * glow
                b = b + 170 * glow
                If d < 10.5 Then
                    r = 255: g = 250: b = 232
                    If Sin(xx * 0.8 + yy * 0.5) * Sin(xx * 0.3 - yy * 0.7) > 0.55 Then r = 232: g = 230: b = 214
                End If
            End If
            SetPixel img, x, y, RGB(CInt(Min(255.0, r)), CInt(Min(255.0, g)), CInt(Min(255.0, b)))
        Next
    Next
    Return img
End Function

' BuildBackdrop puts the painted sky on a plane far behind the sea boards, with a lit moon-glow and 110 star points.
Sub BuildBackdrop()
    Dim img, tex, i As Integer
    Dim pts As Integer
    img = MakeSky()
    tex = CreateTexture(img)
    FreeImage img
    backdrop = CreatePlane()
    RotateEntity backdrop, 90, 0, 0
    ScaleEntity backdrop, 15, 1, 8.4
    PositionEntity backdrop, 0, 3.4, -4.6
    EntityTexture backdrop, tex
    EntityTexture backdrop, tex, "emissive"
    EntityEmissive backdrop, RGB(255, 255, 255), 0.85
    EntityPBR backdrop, 0, 1
    EntityShadow backdrop, False, False
    pts = CreatePoints(2)
    For i = 0 To 109
        AddPoint pts, -6.8 + Frac01() * 13.6, 1.6 + Frac01() * 4.8, -4.5, Mix(RGB(120, 130, 170), RGB(255, 250, 235), Frac01())
    Next
    EntityEmissive pts, RGB(255, 255, 255), 1.4
End Sub

' FootGlow sets the footlight bulbs' glow (0-1).
Public Sub FootGlow(v As Double)
    Dim i As Integer
    If Abs(v - lastFoot) < 0.004 Then Exit Sub
    lastFoot = v
    For i = 0 To 12
        EntityEmissive bulbs(i), RGB(255, 190, 110), 0.1 + 0.9 * v
    Next
End Sub

' BuildStage builds the whole theatre.
Public Sub BuildStage()
    BuildFloor
    BuildArch
    BuildFront
    BuildWalls
    BuildBackdrop
    BuildCurtains
End Sub
