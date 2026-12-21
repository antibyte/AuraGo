' Volcano Night
' ----------------------------------------------------------------------------
' Shows: the 2D particle system at full strength - presets and custom emitters, a sprite sheet that cools frame by
' frame, wind and attractor zones, bouncing, sticking and dying collisions on walls and the ground, sub-emitter chains
' that pass their speed on, additive and normal blending, prewarming, and parallax layers through the camera.
'
' A volcanic island smokes and glows under the moon. Lava fountains from the crater, blobs tumble down the ledges and
' cool to crust, rain splashes on rock and sand, and fireflies dance around the lantern on the beach. Click or
' press F for a firework, Space for an eruption, D for a storm of up to 18,000 particles, S for slow motion; the mouse
' pushes the smoke aside. Esc quits. Even the soft lights are particles: overlapping glows whose sum stays steady.
Import scene
Import effects

Dim dt As Double

Screen SW, SH
SetFPS 60
BuildScene
BuildEffects
Do
    If KeyHit(KEY_ESCAPE) Then Exit Do
    dt = Min(0.05, DeltaTime())
    st += dt
    camX = 650 + 90 * Wave(st / 48 + 0.25)
    UpdateEffects dt
    Relight
    UpdateParticles dt
    Cls &H000000
    DrawSky
    DrawSkyFx
    DrawRidges
    DrawSmokeFx
    DrawIsland
    DrawLavaFx
    DrawSea
    DrawShore
    DrawNearFx
    DrawFireflies
    Flip
Loop
