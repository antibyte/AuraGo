' lights.bas - light and air of the study, sized with the CR-C7 light math (radiance = albedo / pi x
' irradiance; a spot or point light gives intensity x colour luminance x cos / d squared): a warm spot
' key in the pendant lamp with soft shadows, a cool point rim from the window, a warm hemisphere fill,
' a dim panelled room as the environment, haze, bloom, and dust motes drifting in the lamp's beam
Import room

' EXPOSURE is the one exposure knob (CR-C7); the screenshot review tunes it.
Public Const EXPOSURE = 1.0
Public Const KEYI = 10.0
Public Const RIMI = 3.0
Public Const FILLI = 1.2
Public Const ENVI = 4.0
Public Const LAMPX = -0.6
Public Const LAMPY = 1.84
Public Const LAMPZ = 0.4
Const MOTES = 260
Const CONE = 23
Public Dim keyLight, rimLight, fillLight, shade, diffuser, dust, spawned As Integer
Dim keyCol As Integer = RGB(255, 206, 150)
Dim ax, ay, az, p1x, p1y, p1z, p2x, p2y, p2z, beam, debt As Double

' BuildLights sets the world's light and air and builds the pendant lamp, dark until SetLamp. Key:
' a spot of 10 at 1.5-2.1 m gives the orrery an irradiance of 1.3-3.0; rim: a point of 3 at 0.8-1.7 m;
' fill: a hemisphere of 1.2 plus a WorldSky room (horizon luminance 0.039) at environment 4.
Public Sub BuildLights()
    Dim e As Integer
    Dim a, p1, p2 As Vec3
    WorldSky RGB(26, 22, 22), RGB(70, 52, 40), RGB(20, 15, 12)
    WorldEnvironment ENVI
    WorldExposure EXPOSURE
    WorldShadows True
    WorldFogDensity RGB(70, 52, 40), 0.1
    WorldBloom 0.4, 0.4, 1.0
    keyLight = CreateLight("spot", keyCol, 0)
    PositionEntity keyLight, LAMPX, LAMPY - 0.02, LAMPZ
    LookAt keyLight, 0, 0.2, 0
    LightCone keyLight, CONE, 0.5
    LightShadow keyLight, True, 1024, 4
    rimLight = CreateLight("point", RGB(150, 180, 255), RIMI)
    PositionEntity rimLight, 0.8, 1.0, -0.8
    fillLight = CreateLight("hemisphere", RGB(180, 150, 120), FILLI)
    LightColor fillLight, RGB(180, 150, 120), FILLI, RGB(40, 28, 20)
    shade = CreateCone(40)
    ScaleEntity shade, 0.36, 0.22, 0.36
    PositionEntity shade, LAMPX, LAMPY + 0.11, LAMPZ
    EntityColor shade, RGB(226, 178, 92)
    EntityPBR shade, 1, 0.3
    EntityShadow shade, False, False
    e = CreateCylinder(12)
    ScaleEntity e, 0.012, 1.0, 0.012
    PositionEntity e, LAMPX, LAMPY + 0.72, LAMPZ
    EntityColor e, RGB(226, 178, 92)
    EntityPBR e, 1, 0.3
    EntityShadow e, False, False
    diffuser = CreateCylinder(40)
    ScaleEntity diffuser, 0.32, 0.006, 0.32
    PositionEntity diffuser, LAMPX, LAMPY - 0.005, LAMPZ
    EntityColor diffuser, RGB(90, 80, 66)
    EntityShadow diffuser, False, False
    SetLamp 0
    ' The beam for the dust: its axis from the key light to the aim point and two unit vectors across it.
    a = Vec3(-LAMPX, 0.2 - (LAMPY - 0.02), -LAMPZ)
    beam = a.Length()
    a = a.Normalized()
    p1 = a.Cross(Vec3(0, 1, 0)).Normalized()
    p2 = a.Cross(p1)
    ax = a.X
    ay = a.Y
    az = a.Z
    p1x = p1.X
    p1y = p1.Y
    p1z = p1.Z
    p2x = p2.X
    p2y = p2.Y
    p2z = p2.Z
    dust = CreateEmitter(3000)
    EmitterRate dust, 0, 9
    EmitterMotion dust, 0.012, 180, 0.003, -0.004, 0.002
    EmitterLook dust, RGB(150, 128, 100), RGB(80, 66, 52), 0.006, 0.004
    debt = 0
    spawned = 0
End Sub

' SetLamp sets the pendant lamp to level f (0-1): the key light and the diffuser's glow (luminance
' 0.78 x 3 = 2.34 at full, a bright halo over the bloom threshold 1).
Public Sub SetLamp(f As Double)
    LightColor keyLight, keyCol, KEYI * f
    EntityEmissive diffuser, RGB(255, 224, 180), 3 * f
End Sub

' UpdateDust lets MOTES motes a second appear at random points of the beam (10-90 % down its axis,
' inside 0.7 of its radius there, tan 23 = 0.424); each drifts for 9 s, so about 2,340 float at once.
Public Sub UpdateDust(dt As Double)
    Dim t, r, u, v As Double
    debt += dt * MOTES
    Do While debt >= 1
        debt -= 1
        t = (100 + NextRandom(800)) / 1000 * beam
        r = t * 0.424 * 0.7
        u = (NextRandom(2001) - 1000) / 1000 * r
        v = (NextRandom(2001) - 1000) / 1000 * r
        PositionEntity dust, LAMPX + ax * t + p1x * u + p2x * v, LAMPY - 0.02 + ay * t + p1y * u + p2y * v, LAMPZ + az * t + p1z * u + p2z * v
        EmitBurst dust, 1
        spawned += 1
    Loop
End Sub
