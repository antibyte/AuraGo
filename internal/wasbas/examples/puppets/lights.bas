' lights.bas - light and air of the theatre: a warm tungsten key from the upper left, a cool moon rim from the back
' right, uplight from the footlights, a lantern and the treasure as point lights, a flash for the
' lightning, haze and bloom, and the dust motes in the key beam. The show sets the public levels, ApplyLights
' turns them into light.
Import util

Public Const EXPOSURE = 1.05
Const KEYI = 330.0
Const MOONI = 210.0
Const FILLI = 0.9
Const FOOTI = 70.0
Const FLASHI = 300.0
Public Dim keyL, moonL, fillL, footL, flashL, lampL, chestL, dust As Integer
' Levels set by the show: house (stage light 0-1), foot (footlights 0-1), mood (0 warm, 1 moon blue), flash,
' lamp, window and chest glow (0-1 each).
Public Dim house, foot, mood, flash, lamp, winGlow, chestGlow As Double
Dim debt, lastSig As Double
Dim keyCol As Integer = RGB(255, 192, 128)

' BuildLights sets the world's air and creates the lights.
Public Sub BuildLights()
    WorldSky RGB(8, 9, 20), RGB(22, 26, 48), RGB(6, 6, 10)
    WorldEnvironment 0.55
    WorldExposure EXPOSURE
    WorldShadows True
    WorldFogDensity RGB(14, 16, 30), 0.014
    WorldBloom 0.7, 0.55, 0.92
    keyL = CreateLight("spot", keyCol, 0)
    PositionEntity keyL, -5.2, 7.2, 7.6
    LookAt keyL, -0.4, 1.0, 0
    LightCone keyL, 30, 0.55
    LightShadow keyL, True, 2048, 24
    moonL = CreateLight("spot", RGB(120, 160, 255), 0)
    PositionEntity moonL, 5.0, 5.6, -5.6
    LookAt moonL, -0.3, 1.3, 0.4
    LightCone moonL, 38, 0.6
    fillL = CreateLight("hemisphere", RGB(150, 120, 110), FILLI)
    LightColor fillL, RGB(150, 120, 110), FILLI, RGB(20, 18, 30)
    footL = CreateLight("spot", RGB(255, 150, 70), 0)
    PositionEntity footL, 0, 0.25, 3.7
    LookAt footL, 0, 2.6, -1
    LightCone footL, 52, 0.7
    flashL = CreateLight("spot", RGB(190, 210, 255), 0)
    PositionEntity flashL, 0, 5.5, 1.5
    LookAt flashL, 0, 0.8, -3.2
    LightCone flashL, 64, 0.4
    lampL = CreateLight("point", RGB(255, 168, 80), 0)
    LightRange lampL, 7
    chestL = CreateLight("point", RGB(255, 205, 100), 0)
    LightRange chestL, 4.2
    dust = CreateEmitter(1500)
    EmitterRate dust, 0, 10
    EmitterMotion dust, 0.02, 180, 0.004, -0.004, 0.002
    EmitterLook dust, RGB(170, 150, 120), RGB(90, 80, 70), 0.012, 0.008
End Sub

' ApplyLights turns the show's levels into light: the key and fill lose their warmth with the mood, the moon rim
' gains, and the footlights dim in the storm. It only works when a level moved; the lantern light is set each frame.
Public Sub ApplyLights()
    Dim k, sig As Double
    LightColor lampL, RGB(255, 168, 80), 7 * lamp
    sig = house * 9 + foot * 7 + mood * 5 + flash * 3 + winGlow * 11 + chestGlow * 13
    If Abs(sig - lastSig) < 0.0006 Then Exit Sub
    lastSig = sig
    k = house * (1 - 0.74 * mood)
    LightColor keyL, Mix(keyCol, RGB(150, 170, 230), mood * 0.5), KEYI * k
    LightColor moonL, RGB(120, 160, 255), MOONI * house * (0.4 + 0.75 * mood) + 60 * flash
    LightColor fillL, Mix(RGB(150, 120, 110), RGB(70, 90, 150), mood), FILLI * (0.15 + 0.85 * house) * (1 + 0.6 * mood), RGB(20, 18, 30)
    LightColor footL, RGB(255, 150, 70), FOOTI * foot * (1 - 0.45 * mood)
    LightColor flashL, RGB(190, 210, 255), FLASHI * flash
    LightColor chestL, RGB(255, 196, 96), 3.6 * chestGlow
End Sub

' UpdateDust lets about 40 motes a second appear at random points in the key beam.
Public Sub UpdateDust(dt As Double)
    debt += dt * 40 * house
    Do While debt >= 1
        debt -= 1
        PositionEntity dust, -3 + Frac01() * 6.5, 0.4 + Frac01() * 3.2, -1.5 + Frac01() * 4.2
        EmitBurst dust, 1
    Loop
End Sub
