' ships.bas - six original ship designs, built from primitives only (cubes, spheres, cylinders, cones, tori). A ship is a
' group: BuildShip returns the handle of a pivot that holds its parts. Every ship looks along -Z with its engines at +Z and is
' about 6 metres long. No model files, no pictures.
Public Const HULL = &H98A2B8
Public Const DARK = &H3B4254

' Part adds one primitive to the group g: kind 1 cube, 2 sphere, 3 cylinder (axis Y), 4 cone (tip +Y), 5 torus.
' Size, place and turn follow; col is the paint, glow the colour it shines with (0 = none).
Function Part(g As Integer, kind As Integer, x As Double, y As Double, z As Double, sx As Double, sy As Double, sz As Double, p As Double, w As Double, r As Double, col As Integer, glow As Integer) As Integer
    Dim e As Integer
    Select Case kind
        Case 1: e = CreateCube()
        Case 2: e = CreateSphere(16)
        Case 3: e = CreateCylinder(16)
        Case 4: e = CreateCone(16)
        Case Else: e = CreateTorus(0.1, 32)
    End Select
    EntityParent e, g, False
    PositionEntity e, x, y, z
    ScaleEntity e, sx, sy, sz
    RotateEntity e, p, w, r
    EntityColor e, col
    EntityPBR e, 0.3, 0.45
    If glow <> 0 Then EntityEmissive e, glow, 1.1
    Return e
End Function

' Engine puts a glowing exhaust disc and a dark nozzle at the back of the ship.
Sub Engine(g As Integer, x As Double, y As Double, z As Double, s As Double, glow As Integer)
    Dim e As Integer
    e = Part(g, 3, x, y, z, s, s * 0.9, s, 90, 0, 0, DARK, 0)
    e = Part(g, 2, x, y, z + s * 0.55, s * 0.8, s * 0.8, s * 0.35, 0, 0, 0, 0, glow)
End Sub

' Aurora: a slim courier with a halo ring and a V tail.
Sub Aurora(g As Integer)
    Dim e As Integer, teal As Integer = &H40E0D0
    e = Part(g, 2, 0, 0, 0, 0.95, 0.75, 3.8, 0, 0, 0, HULL, 0)
    e = Part(g, 4, 0, 0, -2.5, 0.75, 1.5, 0.75, -90, 0, 0, HULL, 0)
    e = Part(g, 2, 0, 0.38, -0.9, 0.55, 0.4, 1.0, 0, 0, 0, 0, teal)
    e = Part(g, 5, 0, 0, 0.5, 2.9, 2.9, 2.9, 90, 0, 0, 0, teal)
    e = Part(g, 1, -0.55, 0.6, 2.1, 0.09, 1.1, 0.9, 0, 0, 32, DARK, 0)
    e = Part(g, 1, 0.55, 0.6, 2.1, 0.09, 1.1, 0.9, 0, 0, -32, DARK, 0)
    Engine g, 0, 0, 3.1, 0.6, teal
End Sub

' Polaris: a survey ship, a long spine with a big gold ring, a dome at the bow and two tanks.
Sub Polaris(g As Integer)
    Dim e As Integer, gold As Integer = &HFFC24A, k As Integer
    e = Part(g, 1, 0, 0, 0, 0.4, 0.4, 6.0, 0, 0, 0, DARK, 0)
    e = Part(g, 2, 0, 0, -2.9, 1.5, 1.5, 1.5, 0, 0, 0, HULL, 0)
    e = Part(g, 5, 0, 0, 0.2, 4.2, 4.2, 4.2, 90, 0, 0, 0, gold)
    For k = 0 To 3
        e = Part(g, 1, 0, 0, 0.2, 0.08, 4.0, 0.08, 0, 0, k * 45, DARK, 0)
    Next
    e = Part(g, 3, -0.6, 0, 2.5, 0.55, 1.9, 0.55, 90, 0, 0, HULL, 0)
    e = Part(g, 3, 0.6, 0, 2.5, 0.55, 1.9, 0.55, 90, 0, 0, HULL, 0)
    e = Part(g, 3, 0, 0.95, -2.4, 0.05, 1.5, 0.05, 0, 0, 0, DARK, 0)
    e = Part(g, 2, 0, 1.7, -2.4, 0.2, 0.2, 0.2, 0, 0, 0, 0, gold)
    Engine g, 0, 0, 3.2, 0.7, &HFF9A3C
End Sub

' Meridian: a heavy cruiser, layered hull, a bridge tower, swept wings and four engines.
Sub Meridian(g As Integer)
    Dim e As Integer, vio As Integer = &HB07CFF
    e = Part(g, 1, 0, 0, 0, 1.7, 0.75, 4.6, 0, 0, 0, HULL, 0)
    e = Part(g, 1, 0, 0.55, 0.5, 1.15, 0.5, 2.7, 0, 0, 0, &HAAB2C4, 0)
    e = Part(g, 1, 0, 1.0, 0, 0.55, 0.45, 0.8, 0, 0, 0, HULL, 0)
    e = Part(g, 2, 0, 1.4, 0, 0.3, 0.3, 0.3, 0, 0, 0, 0, vio)
    e = Part(g, 4, 0, 0, -3.1, 1.2, 1.7, 0.75, -90, 0, 0, HULL, 0)
    e = Part(g, 1, -1.7, -0.1, 1.0, 2.0, 0.12, 1.7, 0, -18, 0, DARK, 0)
    e = Part(g, 1, 1.7, -0.1, 1.0, 2.0, 0.12, 1.7, 0, 18, 0, DARK, 0)
    e = Part(g, 1, 0, 0.12, 0, 1.74, 0.07, 3.9, 0, 0, 0, 0, vio)
    Engine g, -0.55, 0.2, 2.6, 0.5, vio
    Engine g, 0.55, 0.2, 2.6, 0.5, vio
    Engine g, -0.55, -0.25, 2.6, 0.5, vio
    Engine g, 0.55, -0.25, 2.6, 0.5, vio
End Sub

' Nautilus: a fat explorer shaped like a spindle, with round windows along its side.
Sub Nautilus(g As Integer)
    Dim e As Integer, grn As Integer = &H6BFF9E, k As Integer, z As Double
    e = Part(g, 2, 0, 0, 0, 2.3, 2.1, 5.6, 0, 0, 0, HULL, 0)
    e = Part(g, 4, 0, 0, 3.4, 1.3, 1.8, 1.3, 90, 0, 0, DARK, 0)
    For k = 0 To 2
        z = -1.5 + k * 1.1
        e = Part(g, 2, -1.04, 0.28, z, 0.25, 0.25, 0.25, 0, 0, 0, 0, grn)
        e = Part(g, 2, 1.04, 0.28, z, 0.25, 0.25, 0.25, 0, 0, 0, 0, grn)
    Next
    e = Part(g, 1, 0, 1.12, 1.1, 0.1, 0.9, 1.7, 0, 0, 0, DARK, 0)
    e = Part(g, 2, 0, 0, -2.75, 0.5, 0.5, 0.35, 0, 0, 0, 0, &HFFE9A8)
    e = Part(g, 5, 0, 0, -1.6, 2.6, 2.6, 2.6, 90, 0, 0, 0, grn)
    Engine g, 0, 0, 4.0, 0.6, grn
End Sub

' Endeavour: a freighter, a thin spine carrying six cargo pods, a cab at the front and three engines.
Sub Endeavour(g As Integer)
    Dim e As Integer, org As Integer = &HFF8A3D, k As Integer, z As Double, c As Integer
    e = Part(g, 1, 0, 0, 0, 0.55, 0.55, 6.6, 0, 0, 0, DARK, 0)
    For k = 0 To 2
        z = -1.8 + k * 1.6
        c = HULL
        If k = 1 Then c = org
        e = Part(g, 1, -0.95, 0, z, 1.2, 1.15, 1.3, 0, 0, 0, c, 0)
        c = org
        If k = 1 Then c = HULL
        e = Part(g, 1, 0.95, 0, z, 1.2, 1.15, 1.3, 0, 0, 0, c, 0)
        e = Part(g, 1, -0.95, 0.4, z, 1.24, 0.06, 1.0, 0, 0, 0, 0, org)
    Next
    e = Part(g, 1, 0, 0.1, -3.4, 1.1, 0.95, 1.1, 0, 0, 0, HULL, 0)
    e = Part(g, 1, 0, 0.3, -3.97, 0.9, 0.22, 0.06, 0, 0, 0, 0, &HFFE9A8)
    Engine g, -0.6, 0, 3.4, 0.55, org
    Engine g, 0.6, 0, 3.4, 0.55, org
    Engine g, 0, 0.55, 3.4, 0.55, org
End Sub

' Kestrel: a small swift scout, a pointed body, swept wings, an amber canopy and two engines.
Sub Kestrel(g As Integer)
    Dim e As Integer, red As Integer = &HFF5A5A
    e = Part(g, 4, 0, 0, -1.0, 0.85, 3.4, 0.85, -90, 0, 0, HULL, 0)
    e = Part(g, 3, 0, 0, 1.3, 0.85, 1.9, 0.85, 90, 0, 0, HULL, 0)
    e = Part(g, 1, -1.5, 0, 0.9, 2.8, 0.08, 1.1, 0, 28, 0, red, 0)
    e = Part(g, 1, 1.5, 0, 0.9, 2.8, 0.08, 1.1, 0, -28, 0, red, 0)
    e = Part(g, 2, 0, 0.32, -0.5, 0.55, 0.42, 1.2, 0, 0, 0, 0, &HFFC04A)
    e = Part(g, 1, 0, 0.6, 1.7, 0.07, 0.95, 0.8, 0, 0, 0, DARK, 0)
    Engine g, -0.38, 0, 2.3, 0.4, red
    Engine g, 0.38, 0, 2.3, 0.4, red
End Sub

' BuildShip makes ship n (1 to 6) and returns its group; 0 when n is no ship.
Public Function BuildShip(n As Integer) As Integer
    Dim g As Integer
    If n < 1 OrElse n > 6 Then Return 0
    g = CreatePivot()
    Select Case n
        Case 1: Aurora g
        Case 2: Polaris g
        Case 3: Meridian g
        Case 4: Nautilus g
        Case 5: Endeavour g
        Case Else: Kestrel g
    End Select
    Return g
End Function
