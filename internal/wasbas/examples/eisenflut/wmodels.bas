' EISENFLUT - wmodels.bas: the walking machines, built from kit blocks. Every kind is built once on first use;
' WmPart hands out copies. Limbs lie along -Z from their joint with +Y as the outer face, feet stand on y = 0.
' Parts: 0 body, 1 its glow, 2 head, 3 its glow, 4 thigh, 5 shin, 6 foot, 7-10 extras of the two bosses.
Import state
Import maths
Import kit
Const ARM = &H2A2B31
Const GUN = &H474B55
Const STEEL = &H8A8E98
Const DARK = &H141417
Const RUST = &H5E2418
Const HAZ = &HC98A1E
Public Dim wmC, wmG, wmLit As Integer
Dim tp(4, 14) As Integer

Public Sub WmB(x As Double, y As Double, z As Double, sx As Double, sy As Double, sz As Double, c As Integer, Optional bev As Double = 0.06, Optional tap As Double = 1)
    Box wmC, x, y, z, sx, sy, sz, c, tap, bev
End Sub

' P is a box turned by pitch, yaw and roll around its middle.
Public Sub WmP(x As Double, y As Double, z As Double, pit As Double, yaw As Double, rol As Double, sx As Double, sy As Double, sz As Double, c As Integer, Optional bev As Double = 0.06, Optional tap As Double = 1)
    KitPose x, y, z, pit, yaw, rol : Box wmC, 0, 0, 0, sx, sy, sz, c, tap, bev : KitReset
End Sub

Public Sub WmT(x1 As Double, y1 As Double, z1 As Double, x2 As Double, y2 As Double, z2 As Double, r1 As Double, r2 As Double, c As Integer, Optional n As Integer = 8)
    Tube wmC, x1, y1, z1, x2, y2, z2, r1, r2, n, c, n > 7
End Sub

' L lights a box, R a rod, in a palette colour.
Public Sub WmL(col As Integer, x As Double, y As Double, z As Double, sx As Double, sy As Double, sz As Double)
    KitGlow col : Box wmG, x, y, z, sx, sy, sz, &HFFFFFF : KitGlow -1 : wmLit += 1
End Sub

Public Sub WmR(col As Integer, x1 As Double, y1 As Double, z1 As Double, x2 As Double, y2 As Double, z2 As Double, r1 As Double, r2 As Double, Optional n As Integer = 10)
    KitGlow col : Tube wmG, x1, y1, z1, x2, y2, z2, r1, r2, n, &HFFFFFF : KitGlow -1 : wmLit += 1
End Sub

' Hull cross-section of eight corners (width w, from y0 to y1), extruded along Z with bevelled ends.
Public Sub WmShell(w As Double, y0 As Double, y1 As Double, z0 As Double, z1 As Double, inset As Double, c As Integer)
    Dim h As Double = y1 - y0 : KitP -w * 0.5, y0 + h * 0.3 : KitP -w * 0.33, y0 : KitP w * 0.33, y0 : KitP w * 0.5, y0 + h * 0.3
    KitP w * 0.45, y0 + h * 0.74 : KitP w * 0.24, y1 : KitP -w * 0.24, y1 : KitP -w * 0.45, y0 + h * 0.74 : KitPrism wmC, z0, z1, c, inset
End Sub

' A hydraulic piston: thick sleeve, bright rod, two collars.
Public Sub WmPiston(x1 As Double, y1 As Double, z1 As Double, x2 As Double, y2 As Double, z2 As Double, rad As Double)
    Dim mx As Double = Mix(x1, x2, 0.55) : Dim my As Double = Mix(y1, y2, 0.55) : Dim mz As Double = Mix(z1, z2, 0.55) : WmT x1, y1, z1, mx, my, mz, rad, rad, GUN
    WmT mx, my, mz, x2, y2, z2, rad * 0.55, rad * 0.55, STEEL : WmT Mix(x1, x2, 0.5), Mix(y1, y2, 0.5), Mix(z1, z2, 0.5), Mix(x1, x2, 0.6), Mix(y1, y2, 0.6), Mix(z1, z2, 0.6), rad * 1.3, rad * 1.3, DARK
End Sub

' A joint drum across X with a steel cap and bolts on each side.
Public Sub WmHub(x As Double, y As Double, z As Double, w As Double, rad As Double)
    WmT x - w / 2, y, z, x + w / 2, y, z, rad, rad, DARK, 12 : WmT x - w * 0.62, y, z, x - w / 2, y, z, rad * 0.55, rad * 0.7, STEEL : WmT x + w / 2, y, z, x + w * 0.62, y, z, rad * 0.7, rad * 0.55, STEEL
    Dim i As Integer
    For i = 0 To 5 : Dim a As Double = i * PI / 3 : WmB x, y + SinR(a) * rad, z + CosR(a) * rad, w * 1.08, rad * 0.17, rad * 0.17, GUN, 0 : Next
End Sub

' A sagging cable of five pieces.
Public Sub WmCable(x1 As Double, y1 As Double, z1 As Double, x2 As Double, y2 As Double, z2 As Double, sag As Double, rad As Double)
    Dim i As Integer : Dim px, py, pz, x, y, z, s As Double : px = x1 : py = y1 : pz = z1
    For i = 1 To 5 : s = i / 5.0 : x = Mix(x1, x2, s) : y = Mix(y1, y2, s) - sag * 4 * s * (1 - s) : z = Mix(z1, z2, s) : WmT px, py, pz, x, y, z, rad, rad, DARK, 5 : px = x : py = y : pz = z : Next
End Sub

' A cooling grille facing +Z with light behind dark slats.
Public Sub WmGrille(x As Double, y As Double, z As Double, w As Double, h As Double, col As Integer)
    Dim i As Integer : WmB x, y, z, w * 1.15, h * 1.2, h * 0.2, DARK
    For i = 0 To 3 : WmL col, x, y - h * 0.36 + i * h * 0.24, z + h * 0.1, w * 0.92, h * 0.07, h * 0.05 : WmB x, y - h * 0.24 + i * h * 0.24, z + h * 0.16, w, h * 0.09, h * 0.14, GUN, 0 : Next
End Sub

' A railing from 1 to 2 with posts about a metre and a half apart: the scale of a person.
Public Sub WmRail(x1 As Double, z1 As Double, x2 As Double, z2 As Double, y As Double)
    Dim i As Integer : Dim n As Integer = Max(1, CInt(Dist3(x2 - x1, 0, z2 - z1) / 1.5))
    For i = 0 To n : WmB Mix(x1, x2, i / n), y + 0.6, Mix(z1, z2, i / n), 0.14, 1.2, 0.14, STEEL, 0 : Next
    WmT x1, y + 1.2, z1, x2, y + 1.2, z2, 0.09, 0.09, HAZ, 4 : WmT x1, y + 0.65, z1, x2, y + 0.65, z2, 0.06, 0.06, STEEL, 4
End Sub

Public Sub WmLadder(x As Double, y0 As Double, y1 As Double, z As Double, ax As Double, az As Double)
    Dim y As Double : WmT x - ax, y0, z - az, x - ax, y1, z - az, 0.09, 0.09, STEEL, 4 : WmT x + ax, y0, z + az, x + ax, y1, z + az, 0.09, 0.09, STEEL, 4
    For y = y0 To y1 Step 0.7 : WmT x - ax, y, z - az, x + ax, y, z + az, 0.05, 0.05, STEEL, 4 : Next
End Sub

' Thigh, shin and foot of kind k: bones l1 and l2, thickness s, ankle height ank.
Public Sub WmLimbs(k As Integer, l1 As Double, l2 As Double, s As Double, ank As Double)
    Dim i As Integer : WmStart : WmHub 0, 0, 0, s * 1.3, s * 0.62 : WmT 0, 0, 0, 0, 0, -l1, s * 0.27, s * 0.24, DARK : WmP 0, s * 0.34, -l1 * 0.48, 0, 0, 0, s * 1.05, s * 0.5, l1 * 0.72, ARM, s * 0.17, 0.66
    WmP 0, s * 0.62, -l1 * 0.42, -3, 0, 0, s * 0.5, s * 0.22, l1 * 0.44, GUN, s * 0.08
    For i = -1 To 1 Step 2
        WmP i * s * 0.48, 0, -l1 * 0.5, 0, 0, i * 8, s * 0.14, s * 0.52, l1 * 0.56, GUN, s * 0.05 : WmCable i * s * 0.3, -s * 0.2, -l1 * 0.06, i * s * 0.34, -s * 0.15, -l1 * 0.94, s * 0.3, s * 0.07
    Next
    WmPiston 0, -s * 0.62, -l1 * 0.06, 0, -s * 0.34, -l1 * 0.78, s * 0.17 : WmHub 0, 0, -l1, s * 1.1, s * 0.52
    If k = W_COLOSSUS Then
        WmLadder 0, s * 0.02, s * 0.02, 0, 0, 0
        For i = 0 To 13 : WmB 0, s * 0.76, -l1 * 0.2 - i * l1 * 0.037, s * 0.34, 0.14, 0.25, STEEL, 0 : Next
        For i = -1 To 1 Step 2 : WmPiston i * s * 0.66, s * 0.25, -l1 * 0.1, i * s * 0.62, s * 0.1, -l1 * 0.86, s * 0.11 : WmB i * s * 0.57, 0, -l1 * 0.3, 0.3, s * 0.3, l1 * 0.1, HAZ, 0 : Next
    End If
    WmKeep k, 4 : WmStart : WmT 0, 0, 0, 0, 0, -l2, s * 0.24, s * 0.16, DARK : KitPose 0, s * 0.16, -l2 * 0.36, -90, 0, 0 : Box wmC, 0, 0, 0, s * 0.95, l2 * 0.6, s * 0.66, ARM, 0.46, s * 0.15
    KitPose 0, s * 0.5, -l2 * 0.3, -87, 0, 0 : Box wmC, 0, 0, 0, s * 0.46, l2 * 0.42, s * 0.2, If(k >= W_GUARD, RUST, GUN), 0.4, s * 0.06 : KitReset
    WmT 0, s * 0.3, s * 0.1, 0, s * 1.25, s * 0.75, s * 0.24, 0.02, STEEL, 6
    For i = -1 To 1 Step 2
        WmPiston i * s * 0.36, -s * 0.3, -l2 * 0.12, i * s * 0.22, -s * 0.12, -l2 * 0.93, s * 0.11 : WmT i * s * 0.3, 0, -l2 * 0.64, i * s * 0.16, 0, -l2 * 0.99, s * 0.09, s * 0.09, STEEL, 6
    Next
    WmCable 0, -s * 0.35, -l2 * 0.05, 0, -s * 0.1, -l2 * 0.7, s * 0.35, s * 0.08
    If k = W_GUARD OrElse k = W_COLOSSUS Then WmP 0, s * 0.72, -l2 * 0.07, -8, 0, 0, s * 1.3, s * 0.3, s * 1.7, ARM, s * 0.12, 0.6 : WmP 0, s * 0.9, -l2 * 0.07, -8, 0, 0, s * 0.3, s * 0.1, s * 1.1, HAZ, 0
    WmKeep k, 5 : WmStart : WmHub 0, ank, 0, s * 0.8, s * 0.36 : WmT 0, ank, 0, 0, ank * 0.3, 0, s * 0.3, s * 0.4, GUN : WmT 0, 0, 0, 0, ank * 0.45, 0, s * 0.74, s * 0.46, ARM, 8
    For i = 0 To 2
        KitPose 0, 0, 0, 0, i * 120, 0 : Box wmC, 0, s * 0.22, -s * 0.95, s * 0.46, s * 0.3, s * 1.05, GUN, 0.6, s * 0.07 : Tube wmC, 0, s * 0.3, -s * 1.38, 0, -s * 0.06, -s * 1.95, s * 0.19, 0.02, 6, STEEL
        Tube wmC, 0, ank * 0.8, -s * 0.2, 0, s * 0.3, -s * 1.1, s * 0.08, s * 0.08, 6, STEEL : KitReset
    Next
    WmKeep k, 6
End Sub

Public Sub WmStart()
    wmC = CreateMesh() : wmG = CreateMesh() : wmLit = 0
End Sub

' Keep2 stores the solid mesh as part n and, when something was lit, the glow mesh as the next part.
Public Sub WmKeep(k As Integer, n As Integer)
    Hull wmC, 0.5, 0.36 : HideEntity wmC : tp(k, n) = wmC
    If wmLit > 0 Then
        KitPalette wmG, 3.2 : HideEntity wmG : tp(k, n + 1) = wmG
    Else
        FreeEntity wmG
    End If
End Sub

Sub Strider()
    Dim s, i As Integer : WmStart : WmShell 2.6, -0.78, 0.8, -1.65, 1.6, 0.35, ARM : WmB 0, 0.86, 0.25, 0.9, 0.24, 2.3, GUN, 0.08, 0.7 : WmB 0, -0.74, 0, 0.9, 0.34, 2.0, DARK
    For s = -1 To 1 Step 2
        WmP s * 1.28, 0.24, 0.05, 0, 0, s * 22, 0.18, 0.82, 2.2, GUN, 0.07 : WmP s * 1.39, 0.26, -0.35, 0, 0, s * 22, 0.06, 0.24, 1.1, RUST, 0 : WmHub s * 1.15, -0.2, -1.25, 0.55, 0.34
        WmHub s * 1.15, -0.2, 1.25, 0.55, 0.34 : WmPiston s * 0.3, -0.8, 0.2, s * 0.95, -0.4, 1.1, 0.09 : WmCable s * 0.35, 0.68, -1.1, s * 0.75, 0.5, 1.3, -0.22, 0.05
        WmT s * 0.55, 0.5, 1.4, s * 0.75, 1.55, 2.1, 0.035, 0.012, STEEL, 5 : WmT s * 0.4, 0.05, 1.75, s * 0.55, 0.9, 2.15, 0.16, 0.13, DARK : WmR G_ORANGE, s * 0.55, 0.9, 2.15, s * 0.565, 0.97, 2.18, 0.1, 0.1
        For i = 0 To 5 : WmB s * 1.02, 0.58, -1.0 + i * 0.4, 0.07, 0.07, 0.07, STEEL, 0 : Next
    Next
    WmB 0, 0.05, 1.7, 1.25, 0.85, 0.4, GUN : WmGrille 0, 0.05, 1.93, 0.95, 0.6, G_ORANGE : WmL G_RED, 0, 1.0, 1.1, 0.12, 0.06, 0.3 : WmKeep 0, 0 : WmStart : WmT 0, -0.4, 0.1, 0, -0.1, 0, 0.4, 0.34, DARK
    WmShell 1.3, -0.3, 0.5, -0.85, 0.45, 0.18, GUN : WmP 0, 0.42, -0.62, -12, 0, 0, 1.0, 0.16, 0.75, ARM, 0.06, 0.75 : WmP 0, -0.3, -0.7, 10, 0, 0, 0.6, 0.14, 0.55, ARM
    WmT 0, 0.08, -0.8, 0, 0.08, -0.93, 0.4, 0.37, DARK, 12 : WmR G_RED, 0, 0.08, -0.9, 0, 0.08, -0.99, 0.27, 0.22
    For s = -1 To 1 Step 2
        WmB s * 0.82, 0, -0.25, 0.34, 0.4, 0.95, ARM, 0.09 : WmT s * 0.82, 0.06, -0.7, s * 0.82, 0.06, -1.95, 0.085, 0.085, STEEL : WmT s * 0.82, 0.06, -1.68, s * 0.82, 0.06, -1.98, 0.14, 0.14, DARK
        WmT s * 0.82, -0.12, -0.7, s * 0.82, -0.12, -1.35, 0.06, 0.06, GUN : WmT s * 0.5, 0.05, 0, s * 0.72, 0.02, 0, 0.14, 0.14, DARK : WmL G_ORANGE, s * 1.0, 0.1, -0.25, 0.03, 0.08, 0.45
        WmL G_RED, s * 0.42, 0.22, -0.87, 0.1, 0.06, 0.04 : WmT s * 0.3, 0.5, 0.2, s * 0.55, 1.05, 0.65, 0.05, 0.015, STEEL, 5
    Next
    WmKeep 0, 2 : WmLimbs 0, 3.0, 4.2, 0.55, 0.45
End Sub

Sub Mortar()
    Dim s, i As Integer : WmStart : WmShell 4.3, -0.95, 0.95, -2.3, 2.3, 0.55, ARM : WmB 0, -1.05, 0, 2.4, 0.4, 3.4, DARK
    For s = -1 To 1 Step 2
        For i = -1 To 1 : WmP s * 2.2, -0.05, i * 1.3, 0, 0, s * 18, 0.22, 1.25, 1.15, If(i = 0, RUST, GUN), 0.08 : Next
        WmHub s * 2.2, -0.3, -1.6, 0.95, 0.55 : WmHub s * 2.2, -0.3, 1.6, 0.95, 0.55 : WmT s * 1.35, 0.95, 0.1, s * 1.35, 0.95, 2.6, 0.55, 0.55, GUN, 12
        For i = 0 To 2 : WmT s * 1.35, 0.95, 0.4 + i * 0.75, s * 1.35, 0.95, 0.56 + i * 0.75, 0.62, 0.62, DARK, 12 : Next
        WmR G_ORANGE, s * 1.35, 0.95, 2.6, s * 1.35, 0.95, 2.66, 0.3, 0.26 : WmCable s * 1.35, 1.45, 1.2, s * 0.6, 1.5, 0.5, -0.3, 0.09 : WmL G_RED, s * 0.9, 0.35, -2.34, 0.6, 0.09, 0.05
    Next
    WmGrille 0, 0, 2.36, 1.9, 0.9, G_ORANGE : WmKeep 1, 0 : WmStart : WmT 0, -0.25, 0, 0, 0.45, 0, 1.45, 1.25, GUN, 14
    For s = -1 To 1 Step 2
        WmP s * 0.92, 0.85, 0, -38, 0, 0, 0.35, 1.3, 1.5, ARM, 0.1, 0.65 : WmHub s * 0.95, 1.05, -0.05, 0.4, 0.42 : WmPiston s * 0.75, 0.35, -1.0, s * 0.62, 1.95, -0.75, 0.14
        WmL G_ORANGE, s * 1.12, 0.75, 0.15, 0.05, 0.12, 0.7
    Next
    WmT 0, 0.5, 0.75, 0, 2.95, -1.45, 0.66, 0.54, DARK, 14 : WmT 0, 0.35, 0.9, 0, 1.25, 0.05, 0.85, 0.8, ARM, 10
    For i = 0 To 2 : WmT 0, 1.45 + i * 0.45, -0.1 - i * 0.405, 0, 1.6 + i * 0.45, -0.24 - i * 0.405, 0.73, 0.72, GUN, 14 : Next
    WmT 0, 2.75, -1.27, 0, 3.15, -1.63, 0.74, 0.74, STEEL, 14 : WmR G_ORANGE, 0, 3.1, -1.58, 0, 3.17, -1.645, 0.46, 0.46 : WmB 0, 0.35, -1.45, 1.0, 0.65, 0.6, GUN, 0.16
    WmT 0, 0.38, -1.7, 0, 0.38, -1.84, 0.3, 0.26, DARK, 12 : WmR G_RED, 0, 0.38, -1.8, 0, 0.38, -1.88, 0.2, 0.16 : WmL G_RED, -0.36, 0.57, -1.76, 0.1, 0.07, 0.04 : WmL G_RED, 0.36, 0.57, -1.76, 0.1, 0.07, 0.04
    WmKeep 1, 2 : WmLimbs 1, 3.2, 4.1, 0.9, 0.55
End Sub

Sub Guard()
    Dim s, i As Integer : WmStart : WmShell 6.0, -2.0, 2.2, -3.4, 3.2, 0.85, ARM : WmB 0, -2.1, 0, 3.0, 0.7, 5.0, DARK, 0.2 : WmB 0, 2.3, -0.4, 2.4, 0.4, 4.4, GUN, 0.14, 0.75
    For s = -1 To 1 Step 2
        ' the two front shields
        WmP s * 2.05, -1.3, -4.7, 8, s * -15, 0, 3.5, 4.6, 0.55, ARM, 0.22 : KitPose s * 2.05, -1.3, -4.7, 8, s * -15, 0
        For i = 0 To 3 : Box wmC, -1.1 + i * 0.72, -1.75, -0.32, 0.3, 0.75, 0.06, HAZ : Next
        Box wmC, 0, 2.05, -0.3, 3.3, 0.35, 0.2, STEEL, 1, 0.08 : Box wmC, s * 1.55, 0, -0.3, 0.3, 3.9, 0.2, GUN, 1, 0.08 : Box wmC, -s * 0.2, 0.4, -0.3, 2.2, 1.8, 0.14, GUN, 0.7, 0.05
        For i = 0 To 6 : Box wmC, -s * 1.55, -1.7 + i * 0.56, -0.3, 0.16, 0.16, 0.1, STEEL : Next
        KitGlow G_RED : Box wmG, -s * 0.2, 1.45, -0.33, 1.7, 0.16, 0.06, &HFFFFFF : KitReset : WmPiston s * 1.6, -0.1, -3.2, s * 2.1, -0.5, -4.35, 0.26 : WmPiston s * 1.6, -1.4, -3.0, s * 2.0, -2.0, -4.25, 0.26
        WmP s * 3.15, 1.35, -0.6, 0, 0, s * 32, 0.6, 2.2, 3.9, GUN, 0.2, 0.8 : WmP s * 3.45, 1.45, -0.6, 0, 0, s * 32, 0.14, 0.4, 3.0, RUST, 0.04 : WmHub s * 3.1, -0.9, -2.7, 1.5, 0.95
        WmHub s * 3.1, -0.9, 2.7, 1.5, 0.95 : WmT s * 1.7, 1.6, 2.1, s * 1.9, 4.1, 2.9, 0.5, 0.42, GUN, 10 : WmT s * 1.87, 3.75, 2.79, s * 1.9, 4.15, 2.92, 0.56, 0.56, DARK, 10
        WmR G_ORANGE, s * 1.9, 4.1, 2.9, s * 1.92, 4.22, 2.94, 0.34, 0.34 : WmCable s * 1.0, 2.2, 1.0, s * 1.4, 0.9, 3.5, -0.9, 0.17 : WmB s * 1.75, 0.3, 3.4, 0.7, 3.0, 1.1, GUN, 0.22
        For i = 0 To 4 : WmL G_AMBER, s * 2.85, -0.45, -1.8 + i * 0.8, 0.1, 0.2, 0.34 : Next
    Next
    ' the reactor in the back, caged
    WmT 0, 0.35, 3.0, 0, 0.35, 3.7, 1.7, 1.55, DARK, 14 : WmR G_ORANGE, 0, 0.35, 3.6, 0, 0.35, 4.15, 1.15, 0.75, 14
    For i = -2 To 2 : WmB i * 0.55, 0.35, 4.25, 0.14, 2.9 - Abs(i) * 0.45, 0.14, DARK, 0 : Next
    WmT -1.5, 0.35, 4.3, 1.5, 0.35, 4.3, 0.1, 0.1, STEEL : WmB 0, 2.0, 3.5, 2.9, 0.45, 1.0, ARM, 0.15 : WmB 0, -1.35, 3.5, 2.9, 0.45, 1.0, ARM, 0.15
    For i = 0 To 1 : WmT -0.9 + i * 1.8, 2.3, 1.4, -0.9 + i * 1.8, 4.3, 1.9, 0.07, 0.02, STEEL, 5 : Next
    WmL G_RED, -0.9, 4.32, 1.9, 0.16, 0.16, 0.16 : WmKeep 2, 0 : WmStart : WmT 0, -1.0, 0.4, 0, -0.2, 0, 1.1, 0.95, DARK, 12 : WmShell 2.8, -0.55, 1.0, -1.7, 0.9, 0.45, GUN
    WmP 0, 0.95, -1.1, -14, 0, 0, 2.5, 0.4, 1.8, ARM, 0.14, 0.72 : WmP 0, -0.65, -1.45, 14, 0, 0, 1.6, 0.4, 1.0, ARM, 0.12 : WmB 0, 0.3, -1.72, 2.0, 0.55, 0.2, DARK
    WmR G_RED, -0.62, 0.3, -1.86, 0.62, 0.3, -1.86, 0.13, 0.13
    For s = -1 To 1 Step 2
        WmT s * 1.2, 0.2, 0, s * 2.0, 0.2, 0, 0.45, 0.45, DARK : WmB s * 2.15, 0.2, -0.4, 0.95, 1.2, 2.2, ARM, 0.26 : WmB s * 2.15, 0.9, -0.3, 0.7, 0.24, 1.8, RUST, 0.08
        For i = -1 To 1 Step 2 : WmT s * 2.15, 0.2 + i * 0.3, -1.4, s * 2.15, 0.2 + i * 0.3, -3.0, 0.2, 0.2, GUN : WmT s * 2.15, 0.2 + i * 0.3, -2.65, s * 2.15, 0.2 + i * 0.3, -3.05, 0.27, 0.27, DARK : Next
        WmR G_ORANGE, s * 2.15, 0.2, -1.5, s * 2.15, 0.2, -1.65, 0.34, 0.34 : WmL G_RED, s * 1.0, 0.66, -1.74, 0.2, 0.09, 0.06 : WmT s * 0.9, 1.0, 0.3, s * 1.5, 2.1, 1.2, 0.1, 0.03, STEEL, 5
    Next
    WmKeep 2, 2 : WmLimbs 2, 5.8, 7.6, 1.75, 1.1
End Sub

Sub Scorpion()
    Dim s, i, j As Integer : Dim z, w, a As Double : WmStart
    For i = 0 To 2
        z = -4.1 + i * 4.1 : w = 5.2 - i * 0.45 : WmShell w, -1.7, 1.2, z - 1.85, z + 1.85, 0.6, ARM : WmP 0, 1.25, z - 0.1, 7, 0, 0, w * 0.55, 0.35, 3.5, GUN, 0.14, 0.7
        WmT 0, 1.3, z + 0.5, 0, 2.75, z + 1.9, 0.34, 0.02, STEEL, 6
        For s = -1 To 1 Step 2
            WmP s * w * 0.4, 0.85, z, 7, 0, s * 30, w * 0.28, 0.3, 3.2, ARM, 0.12, 0.7 : WmP s * w * 0.47, 0.6, z, 0, 0, s * 34, 0.12, 0.3, 2.4, RUST, 0.04
            WmT s * w * 0.5, 0.3, z + 0.8, s * (w * 0.5 + 1.3), 0.7, z + 2.0, 0.25, 0.01, STEEL, 6 : WmHub s * 2.4, -0.4, -4.0 + i * 4.0, 1.0, 0.62 : WmL G_ORANGE, s * w * 0.5, -0.1, z, 0.08, 0.14, 1.7
            WmB s * 0.78, 1.45, z, 0.62, 0.22, 2.0, DARK
            For j = -2 To 2 : WmB s * 0.78, 1.6, z + j * 0.36, 0.56, 0.1, 0.14, GUN, 0 : Next
        Next
        WmT 0, 0, z + 1.6, 0, 0, z + 2.5, 1.35, 1.35, DARK, 10
    Next
    WmHub 0, 0.7, 6.2, 2.4, 1.15 : WmB 0, -1.8, 0, 2.6, 0.7, 10.0, DARK, 0.18 : WmKeep 3, 0 : WmStart : WmShell 3.6, -0.9, 0.95, -2.3, 0.5, 0.6, GUN : WmP 0, 0.95, -1.5, -14, 0, 0, 2.6, 0.4, 2.0, ARM, 0.14, 0.7
    For s = -1 To 1 Step 2
        WmR G_RED, s * 0.65, 0.3, -2.25, s * 0.68, 0.3, -2.45, 0.3, 0.22
        For i = 0 To 2 : WmR G_RED, s * (1.05 + i * 0.22), 0.62 - i * 0.22, -2.2, s * (1.07 + i * 0.22), 0.62 - i * 0.22, -2.36, 0.11, 0.09, 6 : Next
        WmT s * 0.8, -0.6, -2.0, s * 1.15, -1.2, -3.2, 0.3, 0.18, DARK : WmT s * 1.15, -1.2, -3.2, s * 0.35, -1.45, -3.85, 0.18, 0.02, STEEL
        ' the pincer arm
        WmT s * 1.5, -0.2, -0.5, s * 3.9, 0.9, -1.7, 0.55, 0.5, DARK : WmP s * 2.75, 0.75, -1.1, -12, s * -62, 0, 1.0, 0.6, 2.2, ARM, 0.2, 0.75 : WmHub s * 3.95, 0.9, -1.75, 1.0, 0.75
        WmT s * 3.9, 0.9, -1.8, s * 3.7, 0.4, -3.8, 0.55, 0.65, GUN : WmPiston s * 3.0, 1.2, -1.4, s * 3.8, 1.2, -3.6, 0.2 : WmB s * 3.7, 0.3, -4.3, 2.1, 1.3, 1.7, ARM, 0.4, 0.8
        WmB s * 3.7, 1.0, -4.3, 1.3, 0.24, 1.3, RUST, 0.08
        For i = -1 To 1 Step 2
            a = 3.7 + i * 0.75 : WmT s * a, 0.3, -5.0, s * (a + i * 0.35), 0.3, -6.5, 0.5, 0.34, GUN, 6 : WmT s * (a + i * 0.35), 0.3, -6.5, s * (3.7 - i * 0.05), 0.2, -8.0, 0.34, 0.01, STEEL, 6
            WmT s * (a + i * 0.05), 0.3, -6.0, s * (a - i * 0.45), 0.25, -6.5, 0.16, 0.01, STEEL, 5
        Next
        WmL G_ORANGE, s * 3.7, 0.32, -5.17, 1.0, 0.16, 0.06
    Next
    WmKeep 3, 2 : WmStart : WmHub 0, 0, 0, 1.5, 0.62 : WmT 0, 0, 0, 0, 0, -2.9, 0.42, 0.42, DARK : KitPose 0, 0.12, -1.55, -90, 0, 0 : Box wmC, 0, 0, 0, 1.55, 2.1, 1.15, ARM, 0.72, 0.3 : KitReset
    WmP 0, 0.78, -1.4, -5, 0, 0, 0.8, 0.26, 1.7, GUN, 0.1, 0.7 : WmT 0, 0.8, -1.1, 0, 1.75, -0.35, 0.22, 0.01, STEEL, 6
    For s = -1 To 1 Step 2 : WmCable s * 0.75, -0.25, -0.2, s * 0.6, -0.2, -2.8, 0.4, 0.12 : WmB s * 0.82, 0.1, -1.5, 0.14, 0.45, 1.5, RUST, 0.04 : Next
    WmKeep 3, 7 : WmStart : WmHub 0, 0, 0, 1.4, 0.6 : WmT 0, 0, -0.2, 0, 0, -1.3, 0.75, 1.2, ARM, 10 : WmT 0, 0, -1.3, 0, 0, -2.6, 1.2, 0.62, GUN, 10 : WmT 0, 0, -2.55, 0, 0, -2.9, 0.62, 0.55, DARK, 12
    For i = 0 To 2
        KitPose 0, 0, 0, 0, 0, i * 120 : Tube wmC, 0, 0.95, -1.6, 0, 1.25, -3.0, 0.26, 0.16, 6, STEEL : Tube wmC, 0, 1.25, -3.0, 0, 0.5, -4.1, 0.16, 0.01, 6, STEEL
        Box wmC, 0, 1.1, -1.2, 0.3, 0.2, 1.4, RUST, 0.6, 0.05 : KitGlow G_ORANGE : Box wmG, 0.62, 0.9, -1.6, 0.1, 0.1, 0.9, &HFFFFFF : KitReset : wmLit += 1
    Next
    WmR G_RED, 0, 0, -2.85, 0, 0, -3.15, 0.5, 0.3, 12 : WmKeep 3, 8
    ' the back vents, open: raised lids over hot slots
    WmStart
    For i = 0 To 2
        For s = -1 To 1 Step 2 : WmL G_AMBER, s * 0.78, 1.66, -4.1 + i * 4.1, 0.55, 0.16, 1.9 : WmP s * 1.3, 1.95, -4.1 + i * 4.1, 0, 0, s * 62, 0.66, 0.12, 2.05, GUN : Next
    Next
    WmKeep 3, 10 : WmLimbs 3, 4.6, 6.4, 1.05, 0.6
End Sub

Public Function WmBuilt(k As Integer) As Boolean
    Return tp(k, 0) <> 0
End Function

' WmPart hands out a visible copy of one part of a kind, or 0 when the kind has no such part.
Public Function WmPart(k As Integer, n As Integer) As Integer
    If tp(k, 0) = 0 Then
        Select Case k
            Case W_STRIDER: Strider
            Case W_MORTAR: Mortar
            Case W_GUARD: Guard
            Case W_SCORPION: Scorpion
        End Select
    End If
    If tp(k, n) = 0 Then Return 0
    Dim e As Integer = CopyEntity(tp(k, n)) : ShowEntity e : Return e
End Function
