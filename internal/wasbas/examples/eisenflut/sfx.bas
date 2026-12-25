' EISENFLUT - sfx.bas: sound effects layered from synth voices (channels 10-16) and Bfxr, placed around the
' camera: quieter, duller, panned and late with distance. Rate limits and a voice budget keep a battle readable.
Import state
Import maths

Const VOICES = 17 ' of 48: music.bas holds itself to 30
Dim vEnd(VOICES - 1), nextOk(20), bfxEnd(7) As Double
Dim gn, pan, lag, bright, engT, engNote, warnT, roarT As Double
Dim cap, sVol, bBoom, bLaser, bHurt, bChime, bSpark As Integer
Dim running As Boolean
Public Sub SfxInit()
    bBoom = Bfxr("boom") : bLaser = Bfxr("laser") : bHurt = Bfxr("hurt") : bChime = Bfxr("chime") : bSpark = Bfxr("spark")
    SynthEffect 11, "drive", 0.1 : SynthEffect 12, "drive", 0.32 : SynthEffect 12, "reverb", 0.3 : SynthEffect 13, "drive", 0.15
    SynthEffect 15, "drive", 0.4 : SynthEffect 15, "delay", 0.14, 130 : SynthEffect 16, "drive", 0.22 : SynthEffect 16, "reverb", 0.36, 45 : sVol = -1
End Sub
' V is one voice: instrument k of the table, pitch n, length ms, velocity, start offset in ms, filter cutoff.
Sub V(ch As Integer, k As Integer, n As Double, ms As Integer, vel As Double, at As Integer, cut As Double)
    Dim now As Double = Timer
    Dim i, busy, slot As Integer
    slot = -1
    For i = 0 To VOICES - 1
        If vEnd(i) > now Then busy += 1 Else slot = i
    Next
    If busy >= cap Or slot < 0 Then Exit Sub
    Dim all As String = "kick 1 260 0 60 lowpass;noise 1 150 0 60 lowpass;noise 1 70 0 30 highpass;noise 30 2600 0.08 700 lowpass;"
    all &= "sine 3 1700 0.05 400 lowpass;bell 1 900 0 350 lowpass;square 1 70 0.25 30 lowpass;brass 170 600 0.85 500 lowpass;"
    all &= "noise 90 320 0.4 160 bandpass;glass 2 350 0.1 220 lowpass;noise 560 40 1 30 highpass;saw 4 300 0.45 90 lowpass;"
    all &= "bass 350 100 1 450 lowpass;noise 350 100 1 450 bandpass;snare 1 190 0 60 lowpass;sine 1 60 0.3 30 lowpass"
    Dim f() As String = Split(Split(all, ";")(k - 1), " ")
    Dim r As Integer = CInt(Val(f(4)))
    Dim wait As Integer = at + CInt(lag * 1000)
    vEnd(slot) = now + (wait + ms + r) / 1000 + 0.04
    SynthPatch ch, f(0)
    SynthEnvelope ch, CInt(Val(f(1))), CInt(Val(f(2))), Val(f(3)), r
    SynthFilter ch, f(5), Clamp(cut * bright, 60, 18000), If(f(5) = "bandpass", 1.4, 0.8)
    SynthNote ch, n, ms, Clamp(vel * gn, 0, 1), pan, wait
End Sub
' Sample plays a Bfxr preset; a far one stays silent, because PlaySound cannot wait.
Sub Sample(h As Integer, vol As Double, pitch As Double)
    Dim i As Integer
    If lag > 0.03 Then Exit Sub
    For i = 0 To 7
        If bfxEnd(i) <= Timer Then
            bfxEnd(i) = Timer + 1.2 / pitch
            PlaySound h, vol * gn * vSfx * 0.85, pan, pitch
            Exit Sub
        End If
    Next
End Sub
' Levels carries vSfx to the running voices at once.
Sub Levels()
    Dim vol As Integer = CInt(Clamp(vSfx * 108, 0, 127))
    If vol = sVol Then Exit Sub
    sVol = vol
    Dim i As Integer
    For i = 10 To 16
        MidiMessage &HB0 + i - 1, 7, vol
    Next
End Sub
' Emit builds effect id; gap is its shortest repeat time, cap the number of voices it may fill up to.
Sub Emit(id As Integer)
    Dim now As Double = Timer
    If id < 0 Or id > 20 Then Exit Sub
    If now < nextOk(id) AndAlso now > nextOk(id) - 5 Then Exit Sub
    Dim gap As Double = 0.1
    cap = 14
    Dim j As Double = Hash2(CInt(Int(now * 977)), id, 5) - 0.5
    Levels
    Select Case id
        Case X_GUN : gap = 0.052 : cap = 11
            V 10, 1, 38 + j * 5, 80, 0.66, 0, 2400 + j * 700 : V 10, 2, 60, 75, 0.8, 0, 5200 + j * 2600 : V 10, 3, 60, 30, 0.55, 0, 3000 + j * 900
            If Hash2(CInt(Int(now * 613)), 3, 9) > 0.6 Then V 10, 6, 96 + j * 6, 45, 0.3, 4, 9000
        Case X_CANNON : gap = 0.2 : cap = 18
            V 12, 3, 60, 70, 1, 0, 3800 : V 11, 1, 27 + j, 420, 0.82, 0, 2600 : V 11, 5, 26, 700, 0.7, 0, 900
            V 12, 2, 60, 450, 1, 12, 1900 : V 15, 6, 74 + j, 800, 0.16, 20, 7000 : V 15, 6, 80.6 + j, 600, 0.1, 20, 7000 : Sample bBoom, 0.5, 0.75
        Case X_MISSILE : gap = 0.085 : V 12, 9, 60, 140, 0.8, 0, 700 + j * 300 : V 12, 9, 60, 380, 0.65, 90, 2100 + j * 500
            V 11, 1, 36 + j * 3, 110, 0.6, 0, 1200
        Case X_NOVA : gap = 1.2 : cap = 18
            V 16, 11, 60, 600, 0.9, 0, 1400 : V 16, 12, 38, 240, 0.3, 0, 900 : V 16, 12, 45, 220, 0.34, 200, 1500
            V 16, 12, 50, 200, 0.4, 400, 2600 : V 11, 1, 22, 600, 0.82, 620, 2600 : V 11, 5, 26, 1700, 0.72, 620, 900
            V 12, 4, 60, 2600, 1, 620, 2100 : V 12, 2, 60, 500, 1, 620, 6000 : V 15, 10, 74, 900, 0.16, 640, 9000
            V 15, 10, 81, 900, 0.13, 700, 9000 : V 15, 6, 62, 1400, 0.16, 620, 6000
        Case X_POP : gap = 0.042 : cap = 9
            V 15, 2, 60, 45, 0.45, 0, 1800 + (j + 0.5) * 3600 : V 15, 16, 66 + j * 22, 40, 0.16, 0, 6000
        Case X_BOOM : gap = 0.09 : cap = 16
            V 11, 1, 29 + j * 4, 300, 0.8, 0, 2200 : V 12, 2, 60, 550, 1, 0, 1900 + j * 700 : V 11, 5, 29 + j * 3, 450, 0.5, 10, 600
            V 12, 9, 60, 260, 0.7, 90, 2600 + j * 900 : Sample bBoom, 0.45, 0.9 + j * 0.2
        Case X_BIGBOOM : gap = 0.35 : cap = 18
            V 12, 3, 60, 70, 0.86, 0, 3000 : V 11, 1, 22, 650, 0.71, 0, 2000 : V 11, 5, 24, 1800, 0.62, 0, 700
            V 12, 4, 60, 2400, 0.86, 0, 1300 : V 12, 4, 60, 2200, 0.69, 380, 420 : V 11, 5, 21, 1500, 0.47, 240, 500
            V 12, 9, 60, 200, 0.65, 260, 1700 : V 12, 9, 60, 180, 0.52, 520, 2600 : V 11, 1, 30, 250, 0.39, 430, 1400 : Sample bBoom, 0.7, 0.5
        Case X_HURT : gap = 0.14 : cap = 18 : V 11, 1, 33 + j * 3, 200, 0.95, 0, 1500 : V 12, 2, 60, 180, 0.95, 0, 2400 : V 12, 6, 55 + j * 2, 260, 0.4, 0, 3000
            V 10, 7, 37, 90, 0.35, 10, 900 : Sample bHurt, 0.4, 0.7 + j * 0.15
        Case X_SHIELD : gap = 0.11 : cap = 16
            V 15, 10, 86 + j * 3, 180, 0.4, 0, 10000 : V 15, 10, 93 + j * 3, 220, 0.28, 30, 10000 : V 15, 9, 60, 120, 0.5, 0, 4200
        Case X_STEP : gap = 0.11 : cap = 13
            V 11, 1, 23 + j * 3, 280, 0.8, 0, 900 : V 12, 2, 60, 260, 1, 8, 700 : V 12, 6, 49 + j * 3, 180, 0.3, 15, 2200
        Case X_PLASMA : gap = 0.08 : cap = 12
            V 15, 12, 74 + j * 3, 45, 0.45, 0, 3400 : V 15, 12, 67 + j * 3, 45, 0.45, 40, 2800 : V 15, 12, 58, 90, 0.45, 80, 2000
            V 15, 9, 60, 110, 0.35, 0, 1500
        Case X_BEAM : gap = 0.13 : cap = 18 : V 16, 12, 88, 60, 0.45, 0, 7000 : V 16, 12, 76, 90, 0.5, 45, 5000 : V 16, 12, 45, 320, 0.55, 90, 1800
            V 12, 3, 60, 220, 0.7, 0, 3500 : V 11, 5, 31, 380, 0.8, 0, 500 : Sample bLaser, 0.45, 0.55
        Case X_LOCK : gap = 0.05
            V 15, 7, 86 + lockN * 0.5, 35, 0.45, 0, 6000 : V 15, 7, 93 + lockN * 0.5, 45, 0.42, 55, 6000
        Case X_HOP : gap = 0.2 : V 12, 9, 60, 120, 0.7, 0, 600 : V 12, 9, 60, 250, 0.55, 90, 1600 : V 11, 1, 34, 200, 0.75, 0, 900
        Case X_UI : gap = 0.03 : V 15, 10, 88, 40, 0.26, 0, 9000 : V 15, 3, 60, 20, 0.2, 0, 6000
        Case X_UIOK : V 15, 10, 74, 90, 0.34, 0, 9000 : V 15, 10, 81, 200, 0.38, 75, 9000 : V 15, 1, 45, 90, 0.2, 0, 1200
        Case X_UINO : V 15, 7, 46, 90, 0.75, 0, 2200 : V 15, 7, 45, 160, 0.8, 120, 1800
        Case X_RADIO : gap = 0.2 : cap = 16
            V 15, 9, 60, 60, 1, 0, 2300 : V 15, 7, 81, 45, 0.5, 90, 3000 : V 15, 9, 60, 90, 0.85, 150, 1600
        Case X_ROAR : gap = 2.2 : cap = 18 : V 16, 8, 26, 1900, 1, 0, 2200 : V 16, 8, 27, 1900, 0.85, 40, 2600 : V 16, 8, 33, 1700, 0.8, 90, 3200
            V 16, 8, 38.3, 1500, 0.65, 180, 4200 : V 11, 5, 26, 1900, 0.55, 0, 500 : V 12, 4, 60, 2400, 0.55, 100, 420
            V 16, 8, 25, 1300, 0.85, 1600, 900 : V 16, 8, 32, 1200, 0.6, 1650, 1400 : roarT = now + lag
        Case X_ALARM : gap = 1.0 : cap = 18
            Dim i As Integer
            For i = 0 To 3
                V 15, 12, If((i And 1) = 0, 81, 75), 170, 0.6, i * 190, 3200
            Next
        Case X_PICKUP : gap = 0.12 : V 15, 10, 74, 90, 0.28, 0, 9000 : V 15, 10, 78, 90, 0.28, 60, 9000 : V 15, 10, 81, 90, 0.3, 120, 9000
            V 15, 10, 86, 350, 0.32, 180, 10000 : Sample bChime, 0.3, 1.5
    End Select
    nextOk(id) = now + gap
End Sub
' Sfx plays effect id (X_...) at a world point; power 1 is normal. Many calls per frame are fine: it limits itself.
Public Sub Sfx(id As Integer, x As Double, y As Double, z As Double, Optional power As Double = 1)
    Dim dx As Double = x - camX
    Dim dy As Double = y - camY
    Dim dz As Double = z - camZ
    Dim d As Double = Dist3(dx, dy, dz)
    Dim reach As Double = 30
    If id = X_BOOM Or id = X_CANNON Or id = X_STEP Then reach = 70
    If id = X_BIGBOOM Or id = X_ROAR Or id = X_NOVA Then reach = 180
    If d > reach * 6 Then Exit Sub
    gn = Clamp(power * 1.03 * reach / (reach + d), 0, 1.05) : pan = Clamp((dx * rX + dy * rY + dz * rZ) / (d + 6), -1, 1) * 0.85
    lag = If(d > 45, Min(1.4, d / 340), 0.0) : bright = 1 / (1 + d / 110)
    Emit id
End Sub
' SfxUi plays an effect without a place (menu, radio, alarm).
Public Sub SfxUi(id As Integer)
    gn = 1 : pan = 0 : lag = 0 : bright = 1
    Emit id
End Sub
' SfxStep drives the tank's engine sound, the wind, the falling pitch of the roar and the hull warning.
Public Sub SfxStep(engineOn As Boolean)
    Dim now As Double = Timer
    Levels
    ' the colossus horn sags as it blows
    Dim sag As Double = now - roarT
    If sag > 0 AndAlso sag < 3.6 Then
        Dim w As Integer = CInt(8192 - 4500 * Smooth(0.5, 1.5, sag) * If(sag < 1.58, 1.0, 0.0))
        MidiMessage &HEF, w And 127, w \ 128
    End If
    If Not engineOn Then
        If running Then SynthStop 13 : SynthStop 14
        running = False
        Exit Sub
    End If
    Dim s As Double = Clamp(Abs(plSpeed) / 40, 0, 1.4)
    Dim pitch As Double = 38 + s * 10
    If Not running Then engT = 0
    running = True : gn = 1 : pan = 0 : lag = 0 : bright = 1 : cap = 16
    If now >= engT Or now < engT - 4 Or Abs(pitch - engNote) > 2 Then
        SynthStop 13 : SynthStop 14 : engT = now + 2.4 : engNote = pitch : V 13, 13, pitch, 3000, 0.42, 0, 420 + s * 500
        V 13, 13, pitch + 7.1, 3000, 0.09, 0, 900 + s * 2200 : V 14, 14, 60, 3000, 0.55, 0, 350 + s * 1300 + Clamp(plY * 14, 0, 900)
    End If
    Dim bend As Integer = CInt(Clamp(8192 + (pitch - engNote) * 4096, 0, 16383))
    MidiMessage &HEC, bend And 127, bend \ 128 : MidiMessage &HBC, 7, CInt(Clamp(vSfx * 127 * (0.42 + 0.4 * s), 0, 127))
    MidiMessage &HBD, 7, CInt(Clamp(vSfx * 127 * (0.2 + 0.55 * s + Clamp((plY - 6) / 60, 0, 0.5)), 0, 127))
    If plAlive AndAlso plHull < plHullMax * 0.25 AndAlso (now >= warnT Or now < warnT - 2) Then
        warnT = now + 0.9 : V 15, 7, 81, 90, 0.55, 0, 3500 : V 15, 7, 81, 90, 0.55, 150, 3500
    End If
End Sub
