' layout.bas - the domino course and the fallen tracker
' A black lead-in runs from the foot of ramp A into a rainbow spiral that winds inward around the
' origin. Brass splitters on the outer turn send three ivory rays outward; each ends in a second
' splitter and two fanning lines. Every domino is a top-level box body. Its build pose stays here,
' so the camera follows the wave front without reading physics, and the tracker tells a toppled
' domino by its pitch, the YXZ angle of a fall along its path.

Public Const D2R = 0.0174532925199433
Public Const DOMH = 0.5
Public Const DOMW = 0.25
Public Const DOMT = 0.08
Public Const GAP = 0.3
Public Const MAXDOM = 440
Const LEADX = -9.0
Const R0 = 9.0
Const R1 = 2.4
Const SHRINK = 0.52

Public Dim domEnt(MAXDOM) As Integer
Public Dim domX(MAXDOM) As Double
Public Dim domZ(MAXDOM) As Double
Public Dim domYaw(MAXDOM) As Double
Public Dim domDown(MAXDOM) As Boolean
Public Dim mainDom(MAXDOM) As Integer
Public Dim domCount, mainCount, fallenCount, front, bodyCount As Integer
Public Dim rng As Integer = 20261211
Dim master(14) As Integer
Dim checkAt As Integer
' Styles 0-11 are the saturated rainbow bands of the spiral, 12 black lacquer, 13 ivory, 14 the brass splitter.
Dim palette() As Integer = {RGB(232, 44, 36), RGB(246, 100, 22), RGB(250, 164, 20), RGB(236, 208, 36), RGB(130, 204, 40), RGB(34, 178, 84), RGB(20, 172, 160), RGB(30, 146, 230), RGB(44, 86, 226), RGB(104, 56, 210), RGB(182, 50, 200), RGB(236, 46, 134), RGB(30, 30, 36), RGB(238, 230, 214), RGB(214, 170, 90)}

' NextRandom is the demo's own LCG (no Rnd): 0 .. span - 1.
Public Function NextRandom(span As Integer) As Integer
    rng = rng * 1103515245 + 12345
    Return ((rng \ 65536) And 32767) Mod span
End Function

' AddDomino stands a domino of style s at x, z, turned to yaw degrees (forward is -Z turned by yaw).
' The first domino of a style is its master; the others are copies that share its paint. The
' brass splitter (style 14) is 0.9 m wide, so it tips two dominoes side by side.
Sub AddDomino(x As Double, z As Double, yaw As Double, s As Integer)
    Dim e As Integer
    If master(s) = 0 Then
        e = CreateCube()
        If s = 14 Then
            ScaleEntity e, 0.9, DOMH, DOMT
            EntityPBR e, 0.85, 0.35
        Else
            ScaleEntity e, DOMW, DOMH, DOMT
            EntityPBR e, 0, 0.28
            If s = 12 Then EntityPBR e, 0, 0.2
        End If
        EntityColor e, palette(s)
        master(s) = e
    Else
        e = CopyEntity(master(s))
    End If
    PositionEntity e, x, DOMH / 2 + 0.006, z
    RotateEntity e, 0, yaw, 0
    AddBody e, "dynamic", "box", 2
    BodyMaterial e, 0.55, 0.02
    domEnt(domCount) = e
    domX(domCount) = x
    domZ(domCount) = z
    domYaw(domCount) = yaw
    domDown(domCount) = False
    domCount += 1
    bodyCount += 1
End Sub

' AddMain adds a domino of the main path, the one the camera's wave front follows.
Sub AddMain(x As Double, z As Double, yaw As Double, s As Integer)
    AddDomino x, z, yaw, s
    mainDom(mainCount) = domCount - 1
    mainCount += 1
End Sub

' Fan lays ten ivory dominoes from x0, z0 that keep turning 3 degrees a step to one side
' (side -1 left, 1 right; a larger yaw turns left).
Sub Fan(x0 As Double, z0 As Double, yaw0 As Double, side As Integer)
    Dim i As Integer
    Dim x As Double = x0
    Dim z As Double = z0
    Dim yaw As Double = yaw0
    For i = 1 To 10
        AddDomino x, z, yaw, 13
        yaw -= 3 * side
        x -= Sin(yaw * D2R) * GAP
        z -= Cos(yaw * D2R) * GAP
    Next
End Sub

' BuildRay grows a ray from the splitter at x0, z0 (yaw0; th is its polar angle). The first domino
' stands one GAP ahead and 0.3 m outward, turned 25 degrees out; the ray bends out 7 degrees a step
' until it runs straight away from the centre. After 20 dominoes a second splitter feeds two fans.
Sub BuildRay(x0 As Double, z0 As Double, yaw0 As Double, th As Double)
    Dim i, side As Integer
    Dim x, z, yaw, c, s As Double
    yaw = yaw0 + 25
    x = x0 - Sin(yaw0 * D2R) * GAP + Cos(th) * 0.3
    z = z0 - Cos(yaw0 * D2R) * GAP + Sin(th) * 0.3
    For i = 1 To 20
        AddDomino x, z, yaw, 13
        yaw = Min(yaw0 + 90, yaw + 7)
        x -= Sin(yaw * D2R) * GAP
        z -= Cos(yaw * D2R) * GAP
    Next
    AddDomino x, z, yaw, 14
    c = Cos(yaw * D2R)
    s = Sin(yaw * D2R)
    For side = -1 To 1 Step 2
        Fan x - s * GAP + c * 0.3 * side, z - c * GAP - s * 0.3 * side, yaw - 25 * side, side
    Next
End Sub

' BuildCourse lays out the course: 12 black lead-in dominoes walk -Z to (-9, 0); the spiral then
' steps one GAP of arc at a time while its radius shrinks by SHRINK metres a radian. At 250, 330
' and 410 degrees a brass splitter takes the place of a spiral domino and starts a ray.
Public Sub BuildCourse()
    Dim i, fork As Integer
    Dim th, r, yaw As Double
    For i = 0 To 14
        master(i) = 0
    Next
    domCount = 0
    mainCount = 0
    fallenCount = 0
    front = 0
    checkAt = 0
    For i = 0 To 11
        AddMain LEADX, (12 - i) * GAP, 0, 12
    Next
    th = 180 * D2R
    r = R0
    fork = 0
    Do While r > R1
        yaw = 180 - th / D2R
        If fork < 3 AndAlso th >= (250 + 80 * fork) * D2R Then
            AddMain r * Cos(th), r * Sin(th), yaw, 14
            BuildRay r * Cos(th), r * Sin(th), yaw, th
            fork += 1
        Else
            AddMain r * Cos(th), r * Sin(th), yaw, Min(11, (mainCount - 12) * 12 \ 245)
        End If
        th += GAP / r
        r = R0 - SHRINK * (th - 180 * D2R)
    Loop
End Sub

' Tip marks domino i as fallen once its pitch passes 18 degrees.
Sub Tip(i As Integer)
    If domDown(i) Then Exit Sub
    If Abs(EntityPitch(domEnt(i))) > 18 Then
        domDown(i) = True
        fallenCount += 1
    End If
End Sub

' TrackFallen checks 48 dominoes a frame (all of them in eight frames), then moves the wave front
' up to four steps along the main path.
Public Sub TrackFallen()
    Dim n As Integer
    For n = 1 To 48
        Tip checkAt
        checkAt = (checkAt + 1) Mod domCount
    Next
    For n = 1 To 4
        If front + 1 < mainCount Then
            Tip mainDom(front + 1)
            If domDown(mainDom(front + 1)) Then front += 1
        End If
    Next
End Sub
