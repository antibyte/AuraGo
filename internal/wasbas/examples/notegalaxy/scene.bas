' scene.bas - the 3D picture: deep space with a spiral of dust, six glowing suns on an octahedron, one small star per
' note coloured by the mix of suns it belongs to, and an orbit camera that eases towards wherever it is sent.
' Project computes where a world point lands on the screen with the same camera maths, so the labels and the
' mouse picking line up with the 3D picture without asking the renderer.
Import Notes
Import Galaxy
Import Layout
Import Map
Import Map
Public Const SW = 800
Public Const SH = 600
Const FOVD = 50
Const FLY = 48
Const HALOR = 1.2
Public Dim cam As Integer
Public Dim pjx As Double, pjy As Double, pjOk As Boolean
Public Dim cx(MAXN - 1) As Double, cy(MAXN - 1) As Double, cz(MAXN - 1) As Double
Public Dim placed(MAXN - 1) As Integer
Public Dim sunX(NTH - 1) As Double, sunY(NTH - 1) As Double, sunZ(NTH - 1) As Double
Public Dim autoSpin As Boolean = True
Dim star(MAXN - 1) As Integer, bornF(MAXN - 1) As Integer
Dim orx(MAXN - 1) As Double, ory(MAXN - 1) As Double, orz(MAXN - 1) As Double
Public Dim focus As Integer = -1
Dim core(NTH - 1) As Integer, halo(NTH - 1) As Integer
Dim cyaw As Double = 0.6, cpit As Double = 0.34, cdist As Double = 17, ctx As Double, cty As Double, ctz As Double
Dim gyaw As Double = 0.6, gpit As Double = 0.34, gdist As Double = 17, gtx As Double, gty As Double, gtz As Double
Dim camX As Double, camY As Double, camZ As Double, fx As Double, fy As Double, fz As Double
Dim rx As Double, rz As Double, ux As Double, uy As Double, uz As Double
Dim fill As Integer, pulseRing As Integer, selPivot As Integer, hitPivot(2) As Integer, coreOrb As Integer
Dim dust As Integer, glit As Integer, farStars As Integer, tilt As Integer

' Rnd01 is a hash-based number in 0..1 for the backdrop, so every run paints the same sky.
Function Rnd01(k As Integer, s As Integer) As Double
    Return (Hsh(k, 1, s) * 256 + Hsh(k, 2, s)) / 65536
End Function

Function MixColor(i As Integer) As Integer
    Dim t As Integer, r As Double, g As Double, b As Double, w As Double, m As Double
    For t = 0 To NTH - 1
        w = wt(i * NTH + t)
        r = r + w * ((sunCol(t) \ 65536) And 255)
        g = g + w * ((sunCol(t) \ 256) And 255)
        b = b + w * (sunCol(t) And 255)
    Next
    m = Max(r, Max(g, b))
    If m < 1 Then Return RGB(200, 210, 255)
    Return RGB(CInt(r * 255 / m), CInt(g * 255 / m), CInt(b * 255 / m))
End Function

Function Ring(parent As Integer, size As Double, col As Integer) As Integer
    Dim e As Integer = CreateTorus(0.06, 40)
    ScaleEntity e, size, size, size
    EntityColor e, col
    EntityEmissive e, col, 2.2
    EntityParent e, parent, False
    Return e
End Function

' BuildWorld makes the sky, the suns and the rings that are shown on demand.
Public Sub BuildWorld()
    Dim k As Integer, t As Integer, r As Double, a As Double, v As Integer
    WorldClearColor RGB(3, 4, 13)
    WorldBloom 0.9, 0.6, 0.5
    fill = CreateLight("ambient", RGB(70, 80, 130), 1)
    cam = CreateCamera(FOVD)
    CameraRange cam, 0.1, 400
    InitSuns
    For t = 0 To NTH - 1
        sunX(t) = SUNR * sunV(t * 3): sunY(t) = SUNR * sunV(t * 3 + 1): sunZ(t) = SUNR * sunV(t * 3 + 2)
        core(t) = CreateSphere(32)
        ScaleEntity core(t), 0.6, 0.6, 0.6
        EntityColor core(t), sunCol(t)
        EntityEmissive core(t), sunCol(t), 2.1
        halo(t) = CreateSphere(32)
        ScaleEntity halo(t), HALOR, HALOR, HALOR
        EntityColor halo(t), sunCol(t)
        EntityEmissive halo(t), sunCol(t), 1
        EntityAlpha halo(t), 0.1
        PositionEntity core(t), sunX(t), sunY(t), sunZ(t)
        PositionEntity halo(t), sunX(t), sunY(t), sunZ(t)
    Next
    coreOrb = CreateSphere(12)
    EntityColor coreOrb, RGB(190, 205, 255)
    EntityEmissive coreOrb, RGB(190, 205, 255), 1
    ' the dust: two spiral arms with a soft scatter, and a faint shell of far stars
    dust = CreatePoints(2.2)
    glit = CreatePoints(3.4)
    For k = 0 To 3599
        r = 5 + 27 * Rnd01(k, 1) ^ 1.2
        a = (k Mod 2) * 3.14159 + r * 0.2 + (Rnd01(k, 2) - 0.5) * (1.1 + r * 0.05)
        v = 35 + CInt(Rnd01(k, 3) * 85)
        AddPoint dust, Cos(a) * r, (Rnd01(k, 4) - 0.5) * (0.8 + r * 0.08), Sin(a) * r, RGB(CInt(v * 0.75), CInt(v * 0.6), v + 50)
    Next
    For k = 0 To 199
        r = 5 + 24 * Rnd01(k, 5)
        a = (k Mod 2) * 3.14159 + r * 0.2 + (Rnd01(k, 6) - 0.5) * 0.6
        v = 120 + CInt(Rnd01(k, 7) * 120)
        AddPoint glit, Cos(a) * r, (Rnd01(k, 8) - 0.5) * (0.8 + r * 0.08), Sin(a) * r, RGB(v, CInt(v * 0.8), 255)
    Next
    tilt = CreatePivot()
    RotateEntity tilt, 32, 0, 10
    PositionEntity tilt, 0, -2.5, 0
    EntityParent dust, tilt, False
    EntityParent glit, tilt, False
    farStars = CreatePoints(1.6)
    For k = 0 To 899
        a = Rnd01(k, 9) * 6.28318
        r = Rnd01(k, 10) * 2 - 1
        v = 60 + CInt(Rnd01(k, 11) * 150)
        AddPoint farStars, Cos(a) * Sqr(1 - r * r) * 120, r * 120, Sin(a) * Sqr(1 - r * r) * 120, RGB(v, v, Min(255, v + 40))
    Next
    selPivot = CreatePivot()
    Ring selPivot, 0.9, RGB(255, 255, 255)
    HideEntity selPivot
    pulseRing = CreatePivot()
    Ring pulseRing, 1.9, RGB(255, 255, 255)
    HideEntity pulseRing
    For k = 0 To 2
        hitPivot(k) = CreatePivot()
        Ring hitPivot(k), 0.8, RGB(255, 225, 120)
        HideEntity hitPivot(k)
    Next
End Sub

' CameraGoal sends the camera: yaw and pitch in radians, distance, and the point it looks at.
Public Sub CameraGoal(yaw As Double, pit As Double, dist As Double, x As Double, y As Double, z As Double)
    gyaw = yaw: gpit = pit: gdist = dist: gtx = x: gty = y: gtz = z
End Sub

Public Sub CameraHome()
    CameraGoal gyaw, 0.34, 17, 0, 0, 0
End Sub

Public Sub CameraDrag(dx As Double, dy As Double, dz As Double)
    gyaw = gyaw - dx * 0.008: cyaw = cyaw - dx * 0.008
    gpit = Max(-1.3, Min(1.3, gpit + dy * 0.008)): cpit = Max(-1.3, Min(1.3, cpit + dy * 0.008))
    gdist = Max(6, Min(34, gdist - dz * 1.2))
End Sub

' MoveCamera eases the camera towards its goal and works out the view vectors that Project uses.
Public Sub MoveCamera(shift As Double)
    Dim k As Double = 0.075, hy As Double
    If autoSpin Then gyaw = gyaw + 0.004: cyaw = cyaw + 0.004
    cyaw = cyaw + (gyaw - cyaw) * k: cpit = cpit + (gpit - cpit) * k: cdist = cdist + (gdist - cdist) * k
    ctx = ctx + (gtx - ctx) * k: cty = cty + (gty - cty) * k: ctz = ctz + (gtz - ctz) * k
    hy = Cos(cpit)
    fx = -Sin(cyaw) * hy: fy = -Sin(cpit): fz = -Cos(cyaw) * hy
    rx = Cos(cyaw): rz = -Sin(cyaw)
    ux = -rz * fy: uy = rz * fx - rx * fz: uz = rx * fy
    ' shift slides the picture sideways on the screen, to make room for a card
    camX = ctx - fx * cdist - rx * shift: camY = cty - fy * cdist: camZ = ctz - fz * cdist - rz * shift
    PositionEntity cam, camX, camY, camZ
    LookAt cam, camX + fx, camY + fy, camZ + fz
End Sub

' Project turns a world point into screen pixels (pjx, pjy); pjOk is False behind the camera.
Public Sub Project(x As Double, y As Double, z As Double)
    Dim dx As Double = x - camX, dy As Double = y - camY, dz As Double = z - camZ
    Dim zc As Double = dx * fx + dy * fy + dz * fz, sc As Double
    If zc < 0.2 Then pjOk = False: Exit Sub
    sc = (SH / 2) / Tan(FOVD * 3.14159 / 360)
    pjx = SW / 2 + (dx * rx + dz * rz) / zc * sc
    pjy = SH / 2 - (dx * ux + dy * uy + dz * uz) / zc * sc
    pjOk = True
End Sub

' SpawnStar creates the star of note i; until the map is fitted it drifts around the core as a pale spark.
Public Sub SpawnStar(i As Integer)
    star(i) = CreateSphere(10)
    EntityColor star(i), RGB(200, 210, 255)
    EntityEmissive star(i), RGB(200, 210, 255), 0.8
    bornF(i) = 0
    placed(i) = 0
End Sub

' PlaceStar sends star i from where it is now to its place on the map, after a short delay.
Public Sub PlaceStar(i As Integer, ft As Integer, delay As Integer)
    If star(i) = 0 Then SpawnStar i
    orx(i) = cx(i): ory(i) = cy(i): orz(i) = cz(i)
    LayoutNote i
    bornF(i) = ft + delay
    placed(i) = 1
    EntityColor star(i), MixColor(i)
    EntityEmissive star(i), MixColor(i), 1.05
End Sub

' IsHit tells whether note i is one of the three search hits shown.
Function IsHit(i As Integer) As Boolean
    Dim k As Integer
    For k = 0 To hitN - 1
        If hitIdx(k) = i Then Return True
    Next
    Return False
End Function

' StarFrame moves every star: pale sparks swirl round the core while the notes embed, and placed stars fly out
' along an ease-out curve and then breathe a little.
Public Sub StarFrame(ft As Integer, n As Integer, selected As Integer, progress As Double)
    Dim i As Integer, u As Double, e As Double, s As Double, a As Double
    For i = 0 To n - 1
        If star(i) <> 0 Then
            If placed(i) = 0 Then
                a = ft * 0.05 + i * 2.399
                s = 1.1 + 0.5 * Sin(ft * 0.03 + i)
                cx(i) = Cos(a) * s: cy(i) = Sin(a * 0.7 + i) * 0.5: cz(i) = Sin(a) * s
                ScaleEntity star(i), 0.1, 0.1, 0.1
            Else
                u = Max(0, Min(1, (ft - bornF(i)) / FLY))
                e = 1 - (1 - u) * (1 - u) * (1 - u)
                cx(i) = orx(i) + (tgx(i) - orx(i)) * e: cy(i) = ory(i) + (tgy(i) - ory(i)) * e: cz(i) = orz(i) + (tgz(i) - orz(i)) * e
                s = 0.3 * (1 + 0.14 * Sin(ft * 0.11 + i * 1.7))
                If i = selected Then s = 0.42
                If focus >= 0 Then s = s * 0.6: If IsHit(i) Then s = 0.4
                If u < 1 Then s = s * (0.5 + 0.5 * e)
                ScaleEntity star(i), s, s, s
            End If
            PositionEntity star(i), cx(i), cy(i), cz(i)
        End If
    Next
    ScaleEntity coreOrb, 0.25 + 0.2 * progress + 0.04 * Sin(ft * 0.2), 0.25 + 0.2 * progress + 0.04 * Sin(ft * 0.2), 0.25 + 0.2 * progress + 0.04 * Sin(ft * 0.2)
    If placed(0) = 1 Then HideEntity coreOrb Else ShowEntity coreOrb
End Sub

' Marks shows the selection ring, the rings of the top hits and the pulsing ring of the detected sun.
Public Sub Marks(ft As Integer, selected As Integer, hitsOn As Boolean, theme As Integer)
    Dim k As Integer, p As Double, t As Integer, q As Double
    If selected >= 0 Then
        ShowEntity selPivot
        PositionEntity selPivot, cx(selected), cy(selected), cz(selected)
        PointEntity selPivot, cam
    Else
        HideEntity selPivot
    End If
    For k = 0 To 2
        If hitsOn AndAlso k < hitN Then
            ShowEntity hitPivot(k)
            PositionEntity hitPivot(k), cx(hitIdx(k)), cy(hitIdx(k)), cz(hitIdx(k))
            PointEntity hitPivot(k), cam
            p = 1 + 0.18 * Sin(ft * 0.3 + k)
            ScaleEntity hitPivot(k), p, p, p
        Else
            HideEntity hitPivot(k)
        End If
    Next
    ' while a search is shown only the detected sun keeps its glow; the others are dimmed so no sun is cut by the frame
    focus = -1
    If hitsOn Then focus = theme
    For t = 0 To NTH - 1
        p = HALOR: q = 0.6
        If focus >= 0 Then q = 0.22
        If t = focus Then p = HALOR + 0.25 * (0.5 + 0.5 * Sin(ft * 0.25)): q = 0.42
        ScaleEntity halo(t), p, p, p
        ScaleEntity core(t), q, q, q
        If focus >= 0 AndAlso t <> focus Then HideEntity halo(t) Else ShowEntity halo(t)
    Next
    If hitsOn AndAlso theme >= 0 Then
        ShowEntity pulseRing
        PositionEntity pulseRing, sunX(theme), sunY(theme), sunZ(theme)
        PointEntity pulseRing, cam
        p = 0.9 + 0.25 * (0.5 + 0.5 * Sin(ft * 0.25))
        ScaleEntity pulseRing, p, p, p
        EntityColor pulseRing, sunCol(theme)
        EntityEmissive pulseRing, sunCol(theme), 2.4
    Else
        HideEntity pulseRing
    End If
End Sub

' Draw3D renders the world; the 2D overlay of hud.bas is drawn on top afterwards.
Public Sub Draw3D(ft As Integer)
    RotateEntity dust, 0, ft * 0.05, 0
    RotateEntity glit, 0, ft * 0.05, 0
    RenderWorld cam
End Sub

' Metre returns how many pixels one metre is wide at a world point (for the glow around the suns).
Public Function Metre(x As Double, y As Double, z As Double) As Double
    Dim zc As Double = (x - camX) * fx + (y - camY) * fy + (z - camZ) * fz
    If zc < 0.2 Then Return 0
    Return (SH / 2) / Tan(FOVD * 3.14159 / 360) / zc
End Function

Public Function YawNow() As Double
    Return gyaw
End Function

Public Function Sq(x As Double) As Double
    Return x * x
End Function
