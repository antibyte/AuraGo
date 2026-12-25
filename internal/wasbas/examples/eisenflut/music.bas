' EISENFLUT - music.bas: the adaptive orchestral-industrial score. A 16th-note sequencer looks 0.25 s ahead on
' the audio clock and arranges the material of score.bas by mode, biome and heat. Layers change on bar lines,
' a new mode waits for the next half bar behind a cymbal swell and a tom fill.
Import state
Import maths
Import score
Public Dim muBeat As Double ' 1 on every beat, falls to 0: menus and the reactor pulse with it

Dim mode, nextMode, prog, level, sVol As Integer
Dim nextT, beatT, duck As Double
Sub Title(c As Integer, t As Double)
    If scStep = 0 Then
        ScPads 1, 1, c, t, If(scSec = 0, 0.42, 0.34) : ScNote 2, 4, ScLow(c Mod 16), t, scSpb * 15, 0.55
    End If
    Dim k As Integer = scSec Mod 4
    If k = 0 Then
        ScTune 0, 4, 8, 0, t, 0.66
        If (scBar And 3) = 0 Then ScHit "x...............", 7, 17, 38, t, 0.6
    ElseIf k = 2 Then
        ScTune 1, 4, 12, 0, t, 0.6 : ScArp "0.1.2.4.5.4.2.1.", 7, c, 74, t, 0.22
        If scStep = 0 Then ScNote 6, 13, ScNear(ScTone(c, 1), 69), t, scSpb * 15, 0.4
    Else
        ScTune 0, 4, If(k = 1, 10, 9), If(k = 1, 12, 0), t, 0.55, -0.15 : ScTune 0, 5, 8, If(k = 1, 0, 12), t, 0.4, 0.2 : ScWalk 3, 10, c, 64, t, 0.26
        ScHit "x...........o...", 7, 17, 38, t, 0.55
        If k = 3 Then ScHit "x...o.ooo...o.oo", 8, 18, 60, t, 0.28
        If scStep = 0 AndAlso (scBar > 3 Or k = 3) Then ScNote 6, 13, ScNear(ScTone(c, 2), 69), t, scSpb * 15, 0.45
        If scStep = 0 AndAlso scBar = 0 Then ScNote 9, 21, 60, t, 1.2, 0.5
    End If
    If scBar = 7 AndAlso scStep = 0 Then ScNote 9, 23, 60, t, scSpb * 16, 0.28
End Sub
' Brief: a quiet pulse in the low strings, a heartbeat, the first bars of the theme far away.
Sub Brief(c As Integer, t As Double)
    If scStep = 0 Then ScPads 1, 2, c, t, 0.55
    ScBass "r.r.r.r.r.r.r.f.", 5, c, t, If(scStep = 0, 0.75, 0.4), 1.4 : ScHit "x..o............", 7, 16, 36, t, 0.7
    ScHit "..o...o...o...oo", 8, 19, 60, t, 0.3, 0.3 : ScArp "....4.......6...", 7, c, 74, t, 0.3
    If (scSec And 1) = 1 AndAlso scBar > 3 Then
        ScWalk 6, 13, c, 62, t, 0.35
    ElseIf scBar < 2 Then
        ScTune 0, 4, 12, If((scSec And 1) = 0, 12, 0), t, 0.42, 0.2
    End If
    If scBar = 7 AndAlso scStep = 8 Then ScNote 9, 23, 60, t, scSpb * 8, 0.2
End Sub
' Desert: driving hand drums and a Phrygian plucked figure; the theme rides on the hottest layer.
Sub Desert(c As Integer, t As Double)
    If scStep = 0 Then ScPads 1, 1, c, t, If(level = 0, 0.45, 0.3)
    ScHit If(level = 0, "x..o..o.x..o..o.", "..o..o.o..o..o.o"), 7, 16, 43, t, 0.55, -0.3
    ScHit If(level = 0, "o...o...o...o...", "oooxooooxoooxooo"), 8, 19, 60, t, 0.26, 0.35
    If level = 0 Then
        ScBass "r.......r.....n.", 4, c, t, 0.6, 3 : ScArp "0.....2.......1.", 6, c, 62, t, 0.3
        If scBar = 4 Or scBar = 5 Then ScTune 0, 4, 12, 0, t, 0.3
        Exit Sub
    End If
    ScHit "x.....x.x..o....", 7, 15, 31, t, 0.85 : ScHit "....x.......x..o", 8, 18, 60, t, 0.6 : ScBass "r..r..r.r.r..nf.", 5, c, t, 0.7, 1.6
    ScArp "0.01.0.20.10.0.2", 6, c, 62, t, 0.45
    If scBar = 7 Then ScFill t, 0.6
    If level < 2 Then ScWalk 4, 10, c, 64, t, 0.3 : Exit Sub
    Dim th As Integer = scSec And 1
    ScTune th, 4, If(scSec And 2, 10, 9), If(scSec And 2, 12, 0), t, 0.6, -0.15
    If th = 0 Then
        ScTune 0, 5, 10, 12, t, 0.26, 0.25
    ElseIf scStep = 0 Or scStep = 6 Or scStep = 10 Then
        ScStab c, t, 0.34
    End If
    If scStep = 0 AndAlso scBar >= 4 Then ScNote 6, 13, ScNear(ScTone(c, 2), 69), t, scSpb * 15, 0.45
    If scStep = 0 AndAlso scBar = 0 Then ScNote 9, 21, 60, t, 1.2, 0.55
End Sub
' Ice: glass arpeggios over cold, thin strings and sparse hard drums.
Sub Ice(c As Integer, t As Double)
    If scStep = 0 Then ScPads 1, 3, c, t, 0.42
    ScArp If(level = 0, "0...2...4...2...", "0245642102456765"), 7, c, 74, t, If(level = 0, 0.4, 0.26)
    If scStep = 0 Then ScNote 2, 4, ScLow(c Mod 16), t, scSpb * If(level = 0, 15, 7), 0.55
    If level = 0 Then  If scBar > 3 Then ScWalk 4, 12, c, 69, t, 0.3 : Exit Sub
    ScBass "........r.....f.", 4, c, t, 0.55, 5 : ScHit "x.......x.x.....", 7, 15, 31, t, 0.75 : ScHit "........x.......", 8, 20, 60, t, 0.55
    ScHit "..o.o.o...o.o.oo", 8, 19, 60, t, 0.28, -0.4
    If scBar = 7 Then ScFill t, 0.45
    If level < 2 Then ScWalk 4, 10, c, 69, t, 0.32 : Exit Sub
    Dim th As Integer = scSec And 1
    ScTune th, 4, If(scSec And 2, 12, 11), 12, t, 0.5, -0.2 : ScTune th, 5, 10, 0, t, 0.42, 0.2 : ScHit "......x.......x.", 7, 16, 45, t, 0.55, 0.3
    If scStep = 0 Then
        ScNote 6, 13, ScNear(ScTone(c, 1), 67), t, scSpb * 15, 0.45
        If (scBar And 3) = 0 Then ScNote 9, 21, 60, t, 1.2, 0.45
    End If
End Sub
' Lava: a forge of anvil, saw bass and brass.
Sub Lava(c As Integer, t As Double)
    If scStep = 0 Then ScPads 1, 2, c, t, 0.42
    ScHit If((scBar And 1) = 0, "....x...........", "....x.....o....."), 9, 22, 79, t, 0.42, 0.45
    If level = 0 Then
        ScBass "r.......r.......", 24, c, t, 0.62, 7 : ScHit "x......x........", 7, 17, 36, t, 0.65
        If scBar > 3 Then ScWalk 4, 8, c, 55, t, 0.34
        Exit Sub
    End If
    ScBass "r.r.r.rnr.r.r.on", 24, c, t, 0.58, 1.5 : ScHit "x..x..x.x..x..x.", 7, 15, 30, t, 0.8 : ScHit "....x.......x...", 8, 18, 60, t, 0.65
    ScHit "..x.....x.....x.", 9, 22, 74, t, 0.3, -0.45
    If scBar = 7 Then ScFill t, 0.65
    If level < 2 Then  If scStep = 0 Or scStep = 10 Then ScStab c, t, 0.36 : Exit Sub
    ScHit "ooooooooooooxxxx", 8, 19, 60, t, 0.24, 0.3 : ScTune If((scSec And 3) = 3, 0, 2), 4, 8, 0, t, 0.62
    If scStep = 0 Or scStep = 3 Or scStep = 10 Then ScStab c, t, 0.36
    If scStep = 0 Then ScNote 6, 14, ScNear(ScTone(c, 0), 62), t, scSpb * 6, 0.55
    If scStep = 0 AndAlso (scBar And 3) = 0 Then ScNote 9, 21, 60, t, 1.2, 0.5
End Sub
' Boss: double kick, the colossus motif in the brass, choir shouts; the theme fights back in every fourth section.
Sub Boss(c As Integer, t As Double)
    If scStep = 0 Then ScPads 1, 1, c, t, 0.3
    ScBass "r.rrr.r.r.rrrnfn", 5, c, t, 0.6, 0.9 : ScHit "x.x...x.x.x..x.x", 7, 15, 30, t, 0.8 : ScHit "....x.......x..x", 8, 18, 60, t, 0.65
    ScHit "xoooxoooxoooxooo", 8, 19, 60, t, 0.22, 0.35
    If scStep = 0 Or scStep = 10 Then ScNote 6, 14, ScNear(ScTone(c, scStep \ 5), 64), t, scSpb * 4, 0.62
    If scBar = 7 Then ScFill t, 0.7
    If scStep = 0 AndAlso (scBar And 3) = 0 Then ScNote 9, 21, 60, t, 1.2, 0.55
    Dim k As Integer = scSec And 3
    If k = 2 Then
        If scStep = 0 Or scStep = 6 Or scStep = 8 Or scStep = 14 Then ScStab c, t, 0.45
        ScArp "0.2.4.2.5.4.2.1.", 6, c, 62, t, 0.4
    ElseIf k = 3 Then
        ScTune 0, 4, 9, 0, t, 0.66, -0.15 : ScTune 0, 5, 10, 12, t, 0.3, 0.2
    ElseIf level > 0 Then
        ScTune 2, 4, 9, 0, t, 0.66, -0.15
        If k = 1 Then ScTune 2, 5, 10, 12, t, 0.34, 0.2
        If scStep = 14 Then ScStab c, t, 0.4
    End If
End Sub
' Victory: two bars of fanfare, the theme in D major, a wide final chord, then a quiet afterglow.
Sub Win(c As Integer, t As Double)
    Dim b As Integer = scSec * 8 + scBar
    Dim keep As Integer = scBar
    If b < 2 Then
        Dim f As String = Mid(If(b = 0, "d.dd..d.f...a...", "D..............."), scStep + 1, 1)
        If f <> "." Then
            Dim n As Integer = If(f = "d", 62, If(f = "f", 66, If(f = "a", 69, 74)))
            Dim held As Double = scSpb * If(f = "D", 15, 1.7)
            ScNote 4, 9, n, t, held, 0.7, -0.2 : ScNote 5, 8, n - If(f = "D", 8, 5), t, held, 0.5, 0.25
        End If
        If scStep = 0 AndAlso b = 1 Then ScPads 1, 1, 18, t, 0.45 : ScNote 9, 21, 60, t, 1.3, 0.8 : ScNote 7, 17, 38, t, 0.9, 0.8
        If b = 0 Then ScFill t, 0.6
        Exit Sub
    End If
    scBar = (b + 6) And 7 ' the theme starts here at its first bar: harmony and melody count two behind
    c = If(b >= 10 AndAlso b < 14, 18, scC(5, scBar))
    If scStep = 0 Then ScPads 1, 1, c, t, 0.42 : ScNote 2, 4, ScLow(c Mod 16), t, scSpb * 15, 0.55
    If b < 10 Then
        ScTune 0, 4, 9, 0, t, 0.6, -0.15, True : ScTune 0, 5, 10, 12, t, 0.3, 0.2, True : ScWalk 3, 8, c, 57, t, 0.3
        ScHit "x.......o...o...", 7, 17, 38, t, 0.6
        If scBar >= 4 AndAlso scStep = 0 Then ScNote 6, 13, ScNear(ScTone(c, 1), 69), t, scSpb * 15, 0.45
    ElseIf b < 14 Then
        If scStep = 0 Then ScNote 6, 13, 74, t, scSpb * 15, 0.4
        ScArp "0...2...4...6...", 7, c, 74, t, 0.3
    ElseIf (b And 7) > 3 Then
        ScTune 0, 4, 12, 0, t, 0.34, 0, True
    End If
    scBar = keep
End Sub
' Defeat: the bass sinks by half steps, the strings fall with it, the theme is only a memory.
Sub Lose(c As Integer, t As Double)
    Dim b As Integer = scSec * 8 + scBar
    If scStep = 0 Then
        ScPads 1, 2, If(b < 8, c, 2), t, 0.55 : ScNote 2, 4, If(b < 8, CInt(Val(Mid("3837363534333133", scBar * 2 + 1, 2))), 38), t, scSpb * 15.5, 0.6
    End If
    If b < 8 AndAlso scStep Mod 8 = 0 Then
        ScNote 4, 10, Val(Mid("81777673726974717065696267706461", scBar * 4 + scStep \ 4 + 1, 2)), t, scSpb * 7.8, 0.46, -0.2
    End If
    ScHit "x...............", 7, 17, 33, t, If(b < 8, 0.5, 0.3)
    If b >= 9 AndAlso (b And 7) < 2 Then
        Dim keep As Integer = scBar
        scBar = scBar And 1 : ScTune 0, 5, 12, 0, t, 0.34, 0.2 : scBar = keep
    End If
End Sub
' StepAt schedules everything that starts on the current 16th, due at time t.
Sub StepAt(t As Double)
    Dim q As Integer = (scSec And 3) + 1
    If scStep = 0 Then
        ' layers move only here, with a gap between the thresholds so that they do not flutter
        If level = 0 AndAlso heat > 0.35 Then level = 1
        If level = 1 AndAlso heat > 0.7 Then level = 2
        If level = 2 AndAlso heat < 0.55 Then level = 1
        If level = 1 AndAlso heat < 0.25 Then level = 0
        Select Case mode
            Case M_TITLE : prog = If(q = 3, 1, 0)
            Case M_BRIEF : prog = If((q And 1) = 1, 3, 0)
            Case M_BATTLE : prog = CInt(Val(Mid(If(biome = B_DESERT, "4141", If(biome = B_ICE, "0101", "3230")), q, 1)))
            Case M_BOSS : prog = CInt(Val(Mid("3320", q, 1)))
            Case Else : prog = mode ' the victory and lament progressions carry the number of their mode
        End Select
    End If
    If (scStep And 3) = 0 Then beatT = t
    Dim c As Integer = scC(prog, scBar)
    ' while a new mode waits for its half bar, the toms announce it
    If nextMode <> mode AndAlso scStep Mod 8 >= 4 Then ScNote 7, 16, 50 - (scStep And 7) * 2, t, 0.15, 0.55
    Select Case mode
        Case M_TITLE : Title c, t
        Case M_BRIEF : Brief c, t
        Case M_BATTLE
            If biome = B_ICE Then Ice c, t
            If biome = B_LAVA Then Lava c, t
            If biome = B_DESERT Then Desert c, t
        Case M_BOSS : Boss c, t
        Case M_WIN : Win c, t
        Case M_LOSE : Lose c, t
    End Select
End Sub
' Start makes the waiting mode the playing one, from the top of its first section.
Sub Start()
    mode = nextMode : scStep = 0 : scBar = 0 : scSec = 0
    scSpb = 15.0 / If(mode = M_TITLE, 76, If(mode = M_BRIEF, 84, If(mode = M_BOSS, 138, If(mode = M_WIN, 100, If(mode = M_LOSE, 60, If(biome = B_ICE, 104, If(biome = B_LAVA, 120, 112)))))))
    SynthStop 1 : SynthStop 6 : sVol = -1
End Sub
' Advance moves the position one 16th on; 8 bars make a section.
Sub Advance()
    scStep = (scStep + 1) And 15
    If scStep > 0 Then Exit Sub
    scBar = (scBar + 1) And 7
    If scBar = 0 Then scSec += 1
End Sub
Public Sub MusicInit()
    ScInit
    ScAudio
    SynthEffect 1, "reverb", 0.34, 24 : SynthEffect 3, "delay", 0.2, 268
    SynthEffect 4, "reverb", 0.26, 30 : SynthEffect 6, "reverb", 0.45, 40
    SynthEffect 8, "reverb", 0.12 : SynthEffect 9, "reverb", 0.3
End Sub
Public Sub MusicMode(m As Integer)
    If m = nextMode Then Exit Sub
    nextMode = m
    If m = M_NONE Then
        Dim ch As Integer
        For ch = 1 To 9
            SynthStop ch
        Next
        mode = M_NONE
    ElseIf mode = M_NONE Then
        Start
        nextT = ScClock() + 0.08
    Else
        ' a cymbal swells up to the change
        ScNote 9, 23, 60, ScClock() + 0.02, Max(0.3, nextT - ScClock() + scSpb * ((8 - scStep Mod 8) Mod 8)), 0.45
    End If
End Sub
' MusicStep schedules the next notes; call it once per frame in every mode.
Public Sub MusicStep()
    ScTick
    Dim now As Double = ScClock()
    ' volume, muting and the dip under each kick act on the sounding notes at once
    Dim trim As Double = If(mode = M_BOSS, 0.9, If(mode = M_TITLE Or mode = M_WIN, 1.12, 1.0))
    Dim vol As Integer = CInt(Clamp(vMusic * 150 * trim, 0, 127))
    Dim i As Integer
    If vol <> sVol Then
        sVol = vol
        For i = 1 To 9
            MidiMessage &HB0 + i - 1, 7, vol
        Next
    End If
    For i = 0 To 7
        If scKick(i) > 0 AndAlso scKick(i) <= now Then scKick(i) = 0 : duck = 1
    Next
    MidiMessage &HB0, 11, CInt(127 - 42 * duck) : duck = Max(0.0, duck - rdt * 6) : muBeat = Max(0.0, muBeat - rdt * 3)
    If mode = M_NONE Then Exit Sub
    ' after a pause or a long frame: no burst, take up again on the next beat
    If nextT < now + 0.004 Or nextT > now + 1.5 Then
        If nextT > now Then nextT = Min(nextT, now + 0.06)
        Do
            nextT += scSpb : Advance ' on the old grid, so the pulse keeps its phase
        Loop Until nextT > now + 0.02 AndAlso (scStep And 3) = 0
        beatT = nextT - scSpb * 4
    End If
    Do While nextT < now + 0.25
        If nextMode <> mode AndAlso scStep Mod If(nextMode >= M_WIN, 4, 8) = 0 Then Start
        StepAt nextT
        nextT += scSpb
        Advance
    Loop
    Dim beat As Double = (now - beatT) / (scSpb * 4)
    beat = beat - Int(beat) : muBeat = (1 - beat) * (1 - beat)
End Sub
