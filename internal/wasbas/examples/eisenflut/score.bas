' EISENFLUT - score.bas: the composed material of the music: the main theme (8 bars in D minor), its answer,
' the colossus motif, the chord progressions, and the orchestra that plays them: instruments, the voice budget
' on the audio clock and the figures (pads, drums, bass, arpeggio). Channels 1-9: pad, bass, ostinato, lead,
' brass, choir, low drums, snare and hats, metal.
Import state
Import maths
' Melodies by 16th step: pitch (0 = nothing starts here) and length in steps. 0 theme, 1 answer, 2 boss motif.
Public Dim scN(2, 127), scL(2, 127) As Integer
' Chords by progression and bar: root pitch class + 16 * kind (0 minor, 1 major, 2 half diminished, 3 sus4, 4 seventh).
' 0 theme, 1 answer, 2 bridge, 3 phrygian, 4 theme over desert harmony, 5 major (victory), 6 lament.
Public Dim scC(6, 7) As Integer
Public Sub ScInit()
    Dim t, i, s, n, at As Integer
    Dim m As String = "62,4,69,8,67,4,69,2,70,6,65,8,69,4,72,8,70,2,69,2,67,12,0,4,"
    m &= "70,4,74,8,72,4,70,2,69,6,65,8,62,4,65,4,70,4,69,4,64,4,67,4,69,8,"
    m &= "74,6,72,2,70,8,72,4,67,4,64,4,67,4,69,6,67,2,65,8,62,4,65,4,70,8,"
    m &= "67,6,69,2,70,8,73,4,76,8,74,2,73,2,74,8,69,4,65,4,64,12,0,4,"
    m &= "50,2,50,1,50,1,51,4,50,4,57,4,56,6,53,2,51,4,50,4,"
    m &= "50,2,50,1,50,1,51,4,53,4,58,4,57,8,51,4,49,4,"
    Dim h As String = "2,26,21,16,7,2,26,25,7,16,21,26,36,25,2,73,26,16,2,2,26,16,57,25,"
    h &= "2,19,2,0,26,0,19,2,2,26,2,0,7,2,19,2,18,23,18,25,23,18,23,25,2,25,21,23,26,2,7,25,"
    Dim p() As String = Split(m, ",")
    For t = 0 To 2
        s = 0
        Do While s < If(t = 2, 64, 128)
            n = CInt(Val(p(at + 1))) : scN(t, s) = CInt(Val(p(at))) : scL(t, s) = n : s += n : at += 2
        Loop
    Next
    ' the boss motif is four bars long and simply comes round again
    For s = 64 To 127
        scN(2, s) = scN(2, s - 64) : scL(2, s) = scL(2, s - 64)
    Next
    p = Split(h, ",")
    For t = 0 To 6
        For i = 0 To 7
            scC(t, i) = CInt(Val(p(t * 8 + i)))
        Next
    Next
End Sub
' ScTone is the pitch class of tone i (0 root, 1 third, 2 fifth, 3 octave or seventh) of chord c.
Public Function ScTone(c As Integer, i As Integer) As Integer
    Dim k As Integer = c \ 16
    Dim v As Integer
    Select Case i
        Case 0 : v = 0
        Case 1 : v = If(k = 1 Or k = 4, 4, If(k = 3, 5, 3))
        Case 2 : v = If(k = 2, 6, 7)
        Case Else : v = If(k = 2 Or k = 4, 10, 12)
    End Select
    Return (c + v) Mod 12
End Function
' ScNear is the pitch of class pc that lies closest to r: the core of the voice leading.
Public Function ScNear(pc As Integer, r As Integer) As Integer
    Dim d As Integer = (pc - r + 144) Mod 12
    Return r + If(d > 6, d - 12, d)
End Function
' The playing position, shared with music.bas: 16th, bar of the section, section, seconds per 16th.
Public Dim scStep, scBar, scSec As Integer
Public Dim scSpb As Double
Public Dim scKick(7) As Double ' times of the latest kicks, for the dip of the pads
Const VOICES = 30 ' of 48: the rest belongs to the effects
Dim vEnd(VOICES - 1), rel(9), mixOf(9), clkBase, clkPos, clkAt As Double
Dim insOf(9), pv(2), sClk, kickN As Integer
Public Sub ScAudio()
    sClk = Bfxr("powerup")
    LoopSound sClk, 0, 0, 0.25
    pv(0) = 57 : pv(1) = 62 : pv(2) = 69
End Sub
' The audio clock is the position of a silent looping sound: exact where Timer is not, and it stands still with
' the sound. Without a sound device (headless) rdt counts instead.
Public Function ScClock() As Double
    Dim p As Double = SoundPosition(sClk) * 4
    Dim w As Double = SoundDuration(sClk) * 4
    ' Timer only counts the whole loops that passed, so that a stalled frame cannot lose one
    If w > 0 Then clkBase += Max(0, CInt((Timer - clkAt - (p - clkPos)) / w)) * w
    clkPos = p : clkAt = Timer
    Return clkBase + p
End Function
Public Sub ScTick()
    If Not SoundPlaying(sClk) Then LoopSound sClk, 0, 0, 0.25 : clkBase += rdt
End Sub
' Instruments count from 1: name attack decay sustain release filter cutoff mix. A channel is set only on change.
Sub Ins(ch As Integer, k As Integer)
    If insOf(ch) = k Then Exit Sub
    insOf(ch) = k
    Dim all As String = "strings 180 400 0.8 600 lowpass 3800 1.2;pad 250 600 0.8 700 lowpass 1300 1.1;strings 250 500 0.75 500 highpass 700 1.7;bass 6 260 0.6 90 lowpass 750 0.55;"
    all &= "bass 4 180 0.25 60 lowpass 1500 0.55;pluck 2 190 0.05 80 lowpass 4500 1.8;glass 3 420 0.05 200 lowpass 9000 1.6;brass 60 300 0.75 220 lowpass 2400 1.5;"
    all &= "brass 25 260 0.55 120 lowpass 4600 1.55;strings 45 300 0.8 240 lowpass 7000 1.5;bell 3 900 0.1 300 lowpass 7000 1.4;flute 60 200 0.8 220 lowpass 3200 1.4;"
    all &= "choir 220 500 0.8 480 lowpass 3000 1.5;choir 25 400 0.6 200 lowpass 4500 1.4;kick 1 300 0 60 lowpass 1400 0.52;tom 1 340 0 80 lowpass 1600 0.85;"
    all &= "tom 1 900 0 200 lowpass 600 0.75;snare 1 170 0 50 lowpass 9500 1.4;hat 1 45 0 20 highpass 8000 1.7;clap 2 140 0 50 bandpass 1700 1.6;"
    all &= "cymbal 2 1300 0 250 highpass 5200 1.3;bell 1 130 0 60 highpass 2600 1.3;cymbal 900 100 1 120 highpass 3800 1.0;saw 8 220 0.5 90 lowpass 1100 0.9"
    Dim f() As String = Split(Split(all, ";")(k - 1), " ")
    Dim r As Integer = CInt(Val(f(4)))
    SynthPatch ch, f(0)
    SynthEnvelope ch, CInt(Val(f(1))), CInt(Val(f(2))), Val(f(3)), r
    SynthFilter ch, f(5), Val(f(6)), 0.8
    rel(ch) = r / 1000 : mixOf(ch) = Val(f(7))
End Sub
' ScNote schedules one note at time t of the audio clock, if one of the music's voices is free.
Public Sub ScNote(ch As Integer, k As Integer, n As Double, t As Double, lenS As Double, vel As Double, Optional pan As Double = 0)
    Dim i As Integer
    Dim now As Double = ScClock()
    For i = 0 To VOICES - 1
        If vEnd(i) <= now Then Exit For
    Next
    If i = VOICES Then Exit Sub
    Ins ch, k
    vEnd(i) = t + lenS + rel(ch) + 0.03
    Dim v As Double = vel * mixOf(ch) * (0.9 + 0.2 * Hash2(scStep + scBar * 16, ch + scSec * 16, CInt(n)))
    SynthNote ch, If(k = 4 Or k = 5, n + 12, n), CInt(lenS * 1000), Min(1.0, v), pan, CInt(Clamp((t - ScClock()) * 1000, 0, 9000))
End Sub
' ScHit plays a drum when the pattern has x (loud) or o (soft) at this 16th.
Public Sub ScHit(pat As String, ch As Integer, k As Integer, n As Integer, t As Double, vel As Double, Optional pan As Double = 0)
    Dim c As String = Mid(pat, scStep + 1, 1)
    If c = "." Then Exit Sub
    ScNote ch, k, n, t, If(k = 17, 0.8, 0.16), vel * If(c = "o", 0.55, 1.0), pan
    If k = 15 Then scKick(kickN And 7) = t : kickN += 1
End Sub
' ScPads holds the chord for a bar; every voice moves to the nearest chord note it can reach.
Public Sub ScPads(ch As Integer, k As Integer, c As Integer, t As Double, vel As Double)
    Dim v, i, used, pick, best, n As Integer
    For v = 0 To 2
        best = -1000
        For i = 0 To 3
            If (used And (1 << i)) = 0 AndAlso (i < 3 Or c \ 16 = 2 Or c \ 16 = 4) Then
                n = ScNear(ScTone(c, i), pv(v))
                If Abs(n - pv(v)) < Abs(best - pv(v)) Then best = n : pick = i
            End If
        Next
        used = used Or (1 << pick)
        If best > 74 Then best -= 12
        If best < 52 Then best += 12
        pv(v) = best : ScNote ch, k, best, t + v * 0.006, scSpb * 15.6, vel, (v - 1) * 0.5
    Next
End Sub
' ScTune plays what melody th starts on this step, transposed; major lifts it into D major.
Public Sub ScTune(th As Integer, ch As Integer, k As Integer, oct As Integer, t As Double, vel As Double, Optional pan As Double = 0, Optional major As Boolean = False)
    Dim i As Integer = scBar * 16 + scStep
    Dim n As Integer = scN(th, i)
    If n = 0 Then Exit Sub
    If major AndAlso (n Mod 12 = 5 Or n Mod 12 = 10 Or n Mod 12 = 0) Then n += 1
    ScNote ch, k, n + oct, t, scL(th, i) * scSpb * 0.93, vel, pan
End Sub
' ScLow is the bass note of pitch class pc, between A1 and G#2.
Public Function ScLow(pc As Integer) As Integer
    Return 33 + (pc + 3) Mod 12
End Function
' ScBass follows a pattern: r root, f fifth, o octave, n a half step above (the Phrygian bite).
Public Sub ScBass(pat As String, k As Integer, c As Integer, t As Double, vel As Double, lenSteps As Double)
    Dim s As String = Mid(pat, scStep + 1, 1)
    If s = "." Then Exit Sub
    Dim n As Integer = ScLow(c Mod 16) + If(s = "f", 7, If(s = "o", 12, If(s = "n", 1, 0)))
    ScNote 2, k, n, t, scSpb * lenSteps, vel
End Sub
' ScArp plays chord notes by a pattern of digits (0-3 the chord, 4-7 the same an octave up).
Public Sub ScArp(pat As String, k As Integer, c As Integer, base As Integer, t As Double, vel As Double)
    Dim s As String = Mid(pat, scStep + 1, 1)
    If s = "." Then Exit Sub
    Dim i As Integer = CInt(Val(s))
    ScNote 3, k, ScNear(ScTone(c, i And 3), base) + 12 * (i \ 4), t, scSpb * 1.5, vel, If((scStep And 1) = 0, -0.45, 0.45)
End Sub
' ScWalk is the counter voice: two half notes a bar that walk through the chord against the melody.
Public Sub ScWalk(ch As Integer, k As Integer, c As Integer, base As Integer, t As Double, vel As Double)
    If scStep Mod 8 <> 0 Then Exit Sub
    Dim i As Integer = If(scStep = 0, 1, If((scBar And 1) = 0, 2, 3))
    ScNote ch, k, ScNear(ScTone(c, i), base - (scBar And 3)), t, scSpb * 7.6, vel, 0.35
End Sub
' ScFill rolls the toms down through the second half of a bar.
Public Sub ScFill(t As Double, vel As Double)
    If scStep >= 8 Then ScNote 7, 16, 52 - scStep - (scStep And 1) * 3, t, 0.15, vel * (0.35 + scStep * 0.04), (scStep - 12) * 0.12
    If scStep >= 12 Then ScNote 8, 18, 60, t, 0.12, vel * (scStep - 10) * 0.09
End Sub
' ScStab is a short two-note brass hit.
Public Sub ScStab(c As Integer, t As Double, vel As Double)
    ScNote 5, 9, ScNear(ScTone(c, 0), 55), t, scSpb * 1.6, vel, -0.3 : ScNote 5, 9, ScNear(ScTone(c, 2), 62), t, scSpb * 1.6, vel, 0.3
End Sub
