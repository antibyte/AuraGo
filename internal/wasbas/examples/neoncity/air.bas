' air.bas - the night air: a violet city-glow sky with haze of the same colour (fog matches the
' horizon, so no band shows), a dim moon and a violet fill, six neon street lights whose glare
' streaks the wet avenue, bloom at 1.2, and thin fast rain around the camera from a streak sprite
Import city

' EXPOSURE is the one exposure knob (CR-C7); the screenshot review tunes it.
Public Const EXPOSURE = 1.0
Const RAINRATE = 420
Const STREETI = 900
Public Dim rain, rainCount As Integer
Dim streetCol() As Integer = {RGB(255, 60, 200), RGB(60, 220, 255), RGB(255, 150, 60), RGB(150, 100, 255), RGB(60, 220, 255), RGB(255, 60, 200)}
Dim debt As Double

' BuildAir sets sky, haze, bloom and lights, and makes the rain emitter: its +Y turned down with an
' 8 degree slant, drops at 18 m/s for 1.3 s, drawn with a one-pixel streak sprite.
Public Sub BuildAir()
    Dim e, i, img, y As Integer
    WorldSky RGB(6, 8, 22), RGB(58, 32, 86), RGB(58, 32, 86)
    WorldEnvironment 1.5
    WorldExposure EXPOSURE
    WorldShadows False
    WorldFogDensity RGB(58, 32, 86), 0.0022
    WorldBloom 1.2, 0.6, 0.9
    e = CreateLight("directional", RGB(140, 160, 255), 0.6)
    RotateEntity e, -35, 150, 0
    e = CreateLight("hemisphere", RGB(80, 60, 150), 1.5)
    LightColor e, RGB(80, 60, 150), 1.5, RGB(30, 20, 40)
    For i = 0 To 5
        e = CreateLight("point", streetCol(i), STREETI)
        PositionEntity e, 0, 9, 250 - 100 * i
        LightRange e, 90
    Next
    img = CreateImage(16, 16)
    For y = 0 To 15
        SetPixel img, 7, y, RGB(60 + y * 12, 64 + y * 12, 72 + y * 11)
    Next
    rain = CreateEmitter(6000, CreateTexture(img))
    RotateEntity rain, 172, 20, 0
    EmitterRate rain, 0, 1.3
    EmitterMotion rain, 18, 2, 0, 0, 0
    EmitterLook rain, RGB(90, 100, 130), RGB(70, 80, 110), 0.55, 0.55
End Sub

' UpdateRain starts RAINRATE bursts of ten drops a second at random points of a 56 x 56 x 12 m box
' 6-18 m above px, py, pz (main passes the camera half a second ahead): about 5,460 drops at once.
Public Sub UpdateRain(px As Double, py As Double, pz As Double, dt As Double)
    debt += dt * RAINRATE
    Do While debt >= 1
        debt -= 1
        PositionEntity rain, px + NextRandom(561) / 10 - 28, py + 6 + NextRandom(121) / 10, pz + NextRandom(561) / 10 - 28
        EmitBurst rain, 10
        rainCount += 10
    Loop
End Sub
