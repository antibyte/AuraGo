' camera.bas - the orbit camera that eases towards wherever it is sent. Project computes where a world point lands on
' the screen with the same camera maths, so the labels and the mouse picking line up with the 3D picture without asking
' the renderer.
Public Const SW = 800
Public Const SH = 600
Public Const FOVD = 50
Public Dim cam As Integer
Public Dim pjx As Double, pjy As Double, pjOk As Boolean
Public Dim autoSpin As Boolean = True
Dim cyaw As Double = 0.6, cpit As Double = 0.34, cdist As Double = 17, ctx As Double, cty As Double, ctz As Double
Dim gyaw As Double = 0.6, gpit As Double = 0.34, gdist As Double = 17, gtx As Double, gty As Double, gtz As Double
Dim camX As Double, camY As Double, camZ As Double, fx As Double, fy As Double, fz As Double
Dim rx As Double, rz As Double, ux As Double, uy As Double, uz As Double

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

' Metre returns how many pixels one metre is wide at a world point (for the glow around the suns).
Public Function Metre(x As Double, y As Double, z As Double) As Double
    Dim zc As Double = (x - camX) * fx + (y - camY) * fy + (z - camZ) * fz
    If zc < 0.2 Then Return 0
    Return (SH / 2) / Tan(FOVD * 3.14159 / 360) / zc
End Function

Public Function YawNow() As Double
    Return gyaw
End Function
