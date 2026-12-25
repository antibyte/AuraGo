' EISENFLUT - tankmodel.bas (owner: combat): the hover tank HABICHT as meshes and its moving joints.
' Every part is built from eight-sided armour segments (TmSeg) and cylinders with hard edges; -Z is forward.
Import state
Import maths
Import kit

Const WH = 13619136 ' off-white armour
Const DK = 3816516 ' dark grey
Const MD = 7829374 ' middle grey
Const AM = 14714916 ' amber paint
Public Dim muX, muY, muZ As Double ' result of TmMuzzle
Dim qx(15), qy(15), qz(15) As Double
Dim root, turret, gun, pods(3), barrels(1), coil(3), muzzle(2), hullM, turM, railM, podM As Integer

' One face of the segment from four of its corners, facing away from the given point.
Sub Face(m As Integer, a As Integer, b As Integer, c As Integer, d As Integer, col As Integer, x As Double, y As Double, z As Double)
    KitP qx(a), qy(a), qz(a) : KitP qx(b), qy(b), qz(b) : KitP qx(c), qy(c), qz(c) : KitP qx(d), qy(d), qz(d) : KitFace m, col, x, y, z
End Sub

' One armour segment around x = cx from the front station z1 to z2 (half width, bottom, top), corners cut by k.
Sub TmSeg(m As Integer, cx As Double, z1 As Double, w1 As Double, b1 As Double, t1 As Double, z2 As Double, w2 As Double, b2 As Double, t2 As Double, k As Double, col As Integer)
    Dim i, j, e As Integer
    Dim w, b, t, c, mx, my, mz As Double
    For e = 0 To 1
        w = If(e = 0, w1, w2) : b = If(e = 0, b1, b2) : t = If(e = 0, t1, t2) : c = Min(k, Min(w, (t - b) * 0.5) * 0.8)
        For i = 0 To 7
            j = e * 8 + i : qx(j) = cx + If(i < 2, w, If(i < 4, If(i = 2, w - c, c - w), If(i < 6, -w, If(i = 6, c - w, w - c))))
            qy(j) = If(i = 0 OrElse i = 5, b + c, If(i = 1 OrElse i = 4, t - c, If(i < 4, t, b))) : qz(j) = If(e = 0, z1, z2)
        Next
    Next
    mx = cx : my = (b1 + t1 + b2 + t2) / 4 : mz = (z1 + z2) / 2
    ' Sides: the top keeps the colour, flanks are a shade darker, the belly is dark.
    For i = 0 To 7 : j = (i + 1) Mod 8 : Face m, i, j, 8 + j, 8 + i, If(i >= 1 AndAlso i <= 3, col, MixRGB(col, 0, If(i > 4, 0.6, 0.14))), mx, my, mz : Next
    For e = 0 To 8 Step 8
        For i = 1 To 5 Step 2 : Face m, e, e + i, e + i + 1, e + i + 2, MixRGB(col, 0, 0.22), mx, my, mz : Next
    Next
    nTri += 28
End Sub

' Finishes an armour mesh (panel textures, paint) and hangs it under a parent.
Function Armour(m As Integer, p As Integer) As Integer
    Hull m, 0.3, 0.5
    If p <> 0 Then EntityParent m, p, False
    Return m
End Function

' Finishes a glowing mesh whose faces carry palette UVs.
Function Lamps(m As Integer, p As Integer, power As Double) As Integer
    KitGlow -1 : KitPalette m, power
    If p <> 0 Then EntityParent m, p, False
    Return m
End Function

' A pivot under a parent at a local place.
Function Joint(p As Integer, x As Double, y As Double, z As Double) As Integer
    Dim e As Integer = CreatePivot()
    If p <> 0 Then EntityParent e, p, False
    PositionEntity e, x, y, z
    Return e
End Function

' Hull, skirts, deck, exhausts, antennas and lamps.
Sub BuildHull()
    Dim m, g, i, s As Integer
    Dim z As Double
    m = CreateMesh() : TmSeg m, 0, -3.65, 0.5, -0.12, 0.08, -2.7, 1.3, -0.38, 0.32, 0.16, WH : TmSeg m, 0, -2.7, 1.3, -0.38, 0.32, -1.3, 1.55, -0.5, 0.62, 0.26, WH
    TmSeg m, 0, -1.3, 1.55, -0.5, 0.62, 1.7, 1.55, -0.5, 0.64, 0.26, WH : TmSeg m, 0, 1.7, 1.55, -0.5, 0.64, 2.75, 1.45, -0.42, 0.58, 0.26, WH : TmSeg m, 0, 2.75, 1.45, -0.42, 0.58, 3.25, 1.05, -0.2, 0.4, 0.18, MD
    ' Glacis plate, its amber chevron and the driver's slit.
    TmSeg m, 0, -2.95, 0.55, 0.14, 0.24, -1.45, 0.95, 0.5, 0.72, 0.08, MD : TmSeg m, 0, -1.62, 0.5, 0.62, 0.78, -1.25, 0.6, 0.6, 0.8, 0.05, DK
    For s = -1 To 1 Step 2
        TmSeg m, s * 0.86, -2.6, 0.07, 0.2, 0.38, -1.6, 0.07, 0.45, 0.66, 0.02, AM
        ' Sponsons with three skirt plates, a stripe on each and rivet blocks.
        TmSeg m, s * 1.62, -2.0, 0.18, -0.2, 0.3, 2.3, 0.18, -0.2, 0.3, 0.08, DK
        For i = 0 To 2
            z = -1.95 + i * 1.34 : TmSeg m, s * 1.9, z, 0.13, -0.42 + If(i = 0, 0.2, 0.0), 0.34, z + 1.26, 0.13, -0.42 + If(i = 2, 0.14, 0.0), 0.4, 0.07, WH : Box m, s * 2.04, 0.12, z + 0.63, 0.03, 0.09, 0.86, AM
            Box m, s * 2.04, -0.14, z + 0.3, 0.04, 0.14, 0.14, DK : Box m, s * 2.04, -0.14, z + 0.95, 0.04, 0.14, 0.14, DK
        Next
        ' Gimbal arms to the four hover pods.
        For i = -1 To 1 Step 2 : Tube m, s * 1.4, -0.1, i * 2.0, s * 2.25, -0.3, i * 2.35, 0.2, 0.15, 6, DK : Tube m, s * 1.5, 0.2, i * 1.7, s * 2.2, -0.14, i * 2.3, 0.07, 0.07, 5, MD : Next
        ' Exhaust nozzles, tail fins, whip antennas and stowage boxes.
        Tube m, s * 0.7, 0.1, 3.05, s * 0.72, 0.1, 3.6, 0.3, 0.38, 10, DK : TmSeg m, s * 1.3, 2.2, 0.05, 0.55, 0.62, 3.15, 0.05, 0.5, 1.12, 0.02, WH
        Tube m, s * 1.15, 0.6, 2.55, s * 1.28, 2.35, 3.0, 0.028, 0.012, 4, DK : TmSeg m, s * 1.22, -1.0, 0.24, 0.62, 0.8, -0.1, 0.24, 0.62, 0.8, 0.07, MD
        Tube m, s * 1.1, 0.55, -1.45, s * 1.1, 0.72, -1.45, 0.14, 0.11, 8, DK
    Next
    ' Engine deck: slats, two round hatches and a pipe.
    Box m, 0, 0.66, 2.3, 1.7, 0.08, 0.95, DK
    For i = 0 To 6 : Box m, 0, 0.72, 1.92 + i * 0.13, 1.5, 0.05, 0.055, MD : Next
    Tube m, -0.8, 0.62, -0.9, -0.8, 0.72, -0.9, 0.34, 0.3, 12, MD : Tube m, 0.8, 0.62, -0.9, 0.8, 0.72, -0.9, 0.34, 0.3, 12, MD : Tube m, -1.3, 0.68, 0.3, -1.3, 0.68, 1.9, 0.07, 0.07, 6, DK : hullM = Armour(m, root)
    g = CreateMesh()
    For s = -1 To 1 Step 2
        KitGlow G_AMBER : Box g, s * 0.9, 0.06, -3.02, 0.3, 0.09, 0.08, 0 : Box g, s * 1.28, 2.37, 3.0, 0.05, 0.05, 0.05, 0 : KitGlow G_ORANGE : Tube g, s * 0.72, 0.1, 3.5, s * 0.72, 0.1, 3.62, 0.19, 0.12, 10, 0
        KitGlow G_RED : Box g, s * 0.62, 0.34, 3.27, 0.34, 0.06, 0.05, 0 : KitGlow G_CYAN : Box g, s * 1.93, 0.27, -1.75, 0.3, 0.05, 0.3, 0
        For i = 0 To 3 : Box g, s * 1.57, 0.02, -2.3 - i * 0.14, 0.05, 0.05, 0.08, 0 : Next
    Next
    KitGlow G_CYAN : Box g, 0, 0.76, -1.6, 0.66, 0.06, 0.03, 0 : g = Lamps(g, root, 3)
End Sub

' Turret with sensor head, hatch and missile boxes; the rail cannon, coils and twin rotary guns.
Sub BuildTurret()
    Dim m, g, i, s, k As Integer
    Dim x, y, a As Double
    turret = Joint(root, 0, 0.64, 0.45) : m = CreateMesh() : Tube m, 0, -0.05, 0, 0, 0.18, 0, 1.2, 1.12, 16, DK : TmSeg m, 0, -1.15, 0.55, 0.16, 0.5, -0.45, 1.02, 0.14, 0.82, 0.2, WH
    TmSeg m, 0, -0.45, 1.02, 0.14, 0.82, 0.75, 0.98, 0.14, 0.86, 0.24, WH : TmSeg m, 0, 0.75, 0.98, 0.14, 0.86, 1.45, 0.72, 0.24, 0.7, 0.16, MD : Tube m, 0.42, 0.84, 0.45, 0.42, 0.98, 0.45, 0.34, 0.28, 12, MD
    Box m, 0.42, 1.01, 0.45, 0.34, 0.05, 0.08, DK : TmSeg m, -0.46, -0.1, 0.2, 0.84, 1.14, 0.45, 0.2, 0.84, 1.14, 0.08, DK : Box m, 0, 0.87, 0.15, 0.14, 0.04, 1.3, AM
    Tube m, 0.7, 0.8, 1.05, 0.72, 1.7, 1.15, 0.022, 0.01, 4, DK
    For s = -1 To 1 Step 2
        ' Missile boxes on the shoulders with six dark tubes each.
        TmSeg m, s * 1.2, -0.05, 0.27, 0.42, 0.86, 1.2, 0.3, 0.36, 0.92, 0.09, WH : Box m, s * 1.2, 0.64, -0.06, 0.46, 0.34, 0.04, DK : Box m, s * 1.2, 0.93, 0.6, 0.5, 0.03, 0.5, MD
        For i = 0 To 5 : x = s * 1.2 + (i Mod 3 - 1) * 0.14 : y = 0.56 + (i \ 3) * 0.16 : Tube m, x, y, -0.06, x, y, -0.11, 0.055, 0.055, 6, MD : Next
        For i = 0 To 2 : Tube m, s * 0.98, 0.45, 1.0 + i * 0.14, s * 1.22, 0.66, 1.0 + i * 0.14, 0.05, 0.06, 5, DK : Next
    Next
    turM = Armour(m, turret) : g = CreateMesh() : KitGlow G_CYAN : Tube g, -0.46, 0.99, -0.12, -0.46, 0.99, -0.15, 0.1, 0.09, 10, 0 : KitGlow G_RED
    For s = -1 To 1 Step 2
        For i = 0 To 5 : x = s * 1.2 + (i Mod 3 - 1) * 0.14 : y = 0.56 + (i \ 3) * 0.16 : Tube g, x, y, -0.11, x, y, -0.12, 0.022, 0.022, 4, 0 : Next
    Next
    KitGlow G_AMBER : Box g, 0, 0.58, 1.46, 0.5, 0.05, 0.03, 0 : g = Lamps(g, turret, 3) : gun = Joint(turret, 0, 0.5, -0.8) : m = CreateMesh() : TmSeg m, 0, -1.0, 0.24, -0.24, 0.22, 0.1, 0.36, -0.3, 0.28, 0.12, MD
    TmSeg m, 0, -4.15, 0.085, 0.1, 0.22, -0.9, 0.13, 0.11, 0.26, 0.04, WH : TmSeg m, 0, -4.15, 0.085, -0.22, -0.1, -0.9, 0.13, -0.26, -0.11, 0.04, WH
    TmSeg m, 0, -4.5, 0.17, -0.27, 0.27, -4.15, 0.15, -0.25, 0.25, 0.08, DK
    For i = 0 To 3 : Box m, 0, 0, -1.5 - i * 0.68, 0.1, 0.22, 0.2, DK : Next
    For s = -1 To 1 Step 2 : TmSeg m, s * 1.03, -0.75, 0.2, -0.2, 0.2, 0.35, 0.22, -0.24, 0.24, 0.09, DK : Tube m, s * 0.3, 0, 0.1, s * 1.0, 0, 0.1, 0.1, 0.1, 8, MD : Next
    railM = Armour(m, gun)
    ' Coil rings around the rails; each lights up in turn while the cannon loads.
    For i = 0 To 3
        g = CreateMesh() : KitGlow G_CYAN
        For k = 0 To 7 : a = k * 0.7854 + 0.39 : Tube g, CosR(a) * 0.3, SinR(a) * 0.3, -1.5 - i * 0.68, CosR(a + 0.7854) * 0.3, SinR(a + 0.7854) * 0.3, -1.5 - i * 0.68, 0.05, 0.05, 5, 0 : Next
        coil(i) = Lamps(g, gun, 0.3)
    Next
    muzzle(0) = Joint(gun, 0, 0, -4.6)
    For s = 0 To 1
        muzzle(s + 1) = Joint(gun, s * 2.06 - 1.03, 0, -2.3) : m = CreateMesh()
        For k = 0 To 5 : a = k * 1.0472 : Tube m, CosR(a) * 0.12, SinR(a) * 0.12, 0, CosR(a) * 0.12, SinR(a) * 0.12, -1.5, 0.045, 0.045, 5, MD : Next
        Tube m, 0, 0, -0.35, 0, 0, -0.48, 0.19, 0.19, 10, DK : Tube m, 0, 0, -1.25, 0, 0, -1.38, 0.18, 0.18, 10, DK : Tube m, 0, 0, 0.1, 0, 0, -0.1, 0.2, 0.2, 10, WH : barrels(s) = Armour(m, gun)
        PositionEntity barrels(s), s * 2.06 - 1.03, 0, -0.75
    Next
End Sub

' Builds the whole tank once: four pods share one mesh.
Public Sub TmBuild()
    Dim m, g, gl, i, k As Integer
    Dim a As Double
    root = Joint(0, 0, -100, 0)
    ' The pods' light on the ground below.
    gl = CreateLight("point", RGB(60, 210, 255), 26) : LightRange gl, 9 : EntityParent gl, root, False : PositionEntity gl, 0, -0.9, 0 : BuildHull : BuildTurret : m = CreateMesh()
    Tube m, 0, -0.3, 0, 0, 0.12, 0, 0.74, 0.68, 14, DK : Tube m, 0, 0.12, 0, 0, 0.3, 0, 0.68, 0.42, 14, WH : Tube m, 0, 0.3, 0, 0, 0.38, 0, 0.24, 0.18, 10, MD : Tube m, 0, -0.3, 0, 0, -0.46, 0, 0.6, 0.66, 14, MD
    For k = 0 To 5 : a = k * 1.0472 : Box m, CosR(a) * 0.66, -0.06, SinR(a) * 0.66, 0.17, 0.3, 0.17, WH : Next
    podM = Armour(m, 0) : g = CreateMesh() : KitGlow G_CYAN : Tube g, 0, -0.45, 0, 0, -0.5, 0, 0.5, 0.36, 14, 0
    For k = 0 To 11 : a = k * 0.5236 : Tube g, CosR(a) * 0.76, -0.04, SinR(a) * 0.76, CosR(a + 0.4) * 0.76, -0.04, SinR(a + 0.4) * 0.76, 0.035, 0.035, 4, 0 : Next
    gl = Lamps(g, 0, 3) : EntityParent gl, podM, False
    For i = 0 To 3 : pods(i) = If(i = 0, podM, CopyEntity(podM)) : EntityParent pods(i), root, False : PositionEntity pods(i), If(i Mod 2 = 0, -2.3, 2.3), -0.36, If(i < 2, -2.35, 2.35) : Next
End Sub

' Places the whole tank; hull pitch and roll in degrees.
Public Sub TmPose(x As Double, y As Double, z As Double, pitch As Double, yaw As Double, roll As Double)
    PositionEntity root, x, y, z : RotateEntity root, pitch, yaw, roll
End Sub

' Turns the turret (relative to the hull), raises the guns and tilts the pods with the thrust.
Public Sub TmAim(turretYaw As Double, gunPitch As Double, podPitch As Double, podRoll As Double)
    Dim i As Integer
    RotateEntity turret, 0, turretYaw, 0 : RotateEntity gun, gunPitch, 0, 0
    For i = 0 To 3 : RotateEntity pods(i), podPitch + If(i < 2, 2.0, -2.0) * SinR(rt * 7 + i), 0, podRoll + If(i Mod 2 = 0, -3.0, 3.0) : Next
End Sub

' Spins the rotary guns, pushes the recoil (0-1) and lights the coils by the cannon's charge (0-1).
Public Sub TmWeapons(spin As Double, gunKick As Double, railKick As Double, charge As Double)
    Dim i As Integer
    Dim p As Double
    For i = 0 To 1 : PositionEntity barrels(i), i * 2.06 - 1.03, 0, -0.75 + gunKick * 0.12 * (1 + SinR(spin * 0.3 + i * 3)) : RotateEntity barrels(i), 0, 0, spin * (i * 2 - 1) : Next
    PositionEntity railM, 0, 0, railKick * 0.55
    For i = 0 To 3 : p = Clamp(charge * 4 - i, 0, 1) : EntityEmissive coil(i), RGB(255, 255, 255), 0.2 + p * If(charge >= 1, 1.7 + SinR(rt * 6 - i) * 0.6, 1.3) : Next
End Sub

' World place of muzzle 0 (rail cannon), 1 or 2 (rotary guns) into muX, muY, muZ.
Public Sub TmMuzzle(k As Integer)
    muX = EntityX(muzzle(k), True) : muY = EntityY(muzzle(k), True) : muZ = EntityZ(muzzle(k), True)
End Sub

' Shows or hides the whole tank.
Public Sub TmShow(vis As Boolean)
    If vis Then ShowEntity root Else HideEntity root
End Sub
