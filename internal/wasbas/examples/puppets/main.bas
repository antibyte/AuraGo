' Puppet Studio
' ----------------------------------------------------------------------------
' Shows: the on-device speech builtins (Narrate, Narrating, NarrationLevel, SpeechSound, NarratorWait and the
' voice list) behind a lit toy theatre, and the complete silent fallback for a run without the speech model.
'
' A captain marionette tells a short tale in five languages. His jaw follows the loudness of his voice, the subtitles
' light up word by word, and each scene of the tale plays on the stage: a storm with lightning, a teapot island, a
' treasure chest, a rain of marshmallows. His parrot repeats key words with SpeechSound sounds that fly around the
' listener. Keys 1-5 change the language, V the voice, Space tells the tale again, Esc ends; drag to look around.
' Without the speech model the same show runs as a silent rehearsal on a syllable clock, with chirps for the parrot.
Import util
Import lights
Import stage
Import sea
Import props
Import captain
Import parrot
Import cam
Import snd
Import tale
Import voice
Import cues
Import ui
Import show
Import controls

Dim st, dt As Double
Dim mx, my, lastMX, lastMY As Integer
Dim dragging As Boolean

' Pointer reads the mouse: a click on the interface or the parrot is handled, any other drag turns the camera.
Sub Pointer()
    Dim px, py As Double
    Dim hit As Boolean = MouseHit(1)
    mx = MouseX()
    my = MouseY()
    drag = False
    dragX = 0
    dragY = 0
    If hit Then
        dragging = True
        If Clicks(mx, my) Then
            dragging = False
        Else
            CameraProject camE, EntityX(parrot, True), EntityY(parrot, True) + 0.3, EntityZ(parrot, True)
            px = ProjectedX()
            py = ProjectedY()
            If px >= 0 AndAlso Abs(mx - px) < 90 AndAlso Abs(my - py) < 90 Then
                ParrotClick
                dragging = False
            End If
        End If
    ElseIf dragging AndAlso MouseDown(1) Then
        drag = True
        dragX = mx - lastMX
        dragY = my - lastMY
    Else
        dragging = False
    End If
    lastMX = mx
    lastMY = my
End Sub

Screen 1280, 720
SetFPS 60
BuildLights
BuildStage
BuildSea
BuildProps
BuildCaptain
BuildParrot
BuildCamera
BuildSounds
InitUi
StartShow
UpdateCamera 0, 0, 0, 1, False, 0, 0
Do
    If Not Keys() Then Exit Do
    dt = Min(0.1, DeltaTime())
    st += dt
    frm += 1
    Pointer
    RunShow st, dt
    RenderWorld camE
    DrawUI mouth
    Flip
Loop
StopAllSound
Silence
