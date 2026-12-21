' cues.bas - the stage acts of the tale, driven by the line number and the seconds since the line began, so they stay
' in step whether the voice is fast or slow: the storm and the moon-blue mood, the lantern that gutters out and
' comes back, three lightning strikes with thunder, the island, the chest, the marshmallow rain and the sounds.
Import util
Import lights
Import stage
Import sea
Import props
Import captain
Import parrot
Import cam
Import snd

Public Dim storm, rainL, islandP, chestA, mallT, lampV As Double
Dim evT(3), evAmp(3), evX(3) As Double
Dim evLine(3) As Integer
Dim fired(3), thundered(3), chimed, treasured, creaked, hopped As Boolean
Dim plopT, lastFlash As Double

' InitCues sets the lightning schedule: two strikes in line 3 (a double one) and a big one, and a far one in line 2.
Public Sub InitCues()
    evLine(0) = 2: evT(0) = 3.4: evAmp(0) = 0.45: evX(0) = 2.4
    evLine(1) = 3: evT(1) = 0.35: evAmp(1) = 0.9: evX(1) = -2.1
    evLine(2) = 3: evT(2) = 0.6: evAmp(2) = 0.7: evX(2) = -2.0
    evLine(3) = 3: evT(3) = 2.9: evAmp(3) = 1.0: evX(3) = 1.7
End Sub

' ResetCues puts every act back to the start of the tale.
Public Sub ResetCues()
    Dim i As Integer
    storm = 0: rainL = 0: islandP = 0: chestA = 0: mallT = -1: lampV = 1
    mood = 0: flash = 0: winGlow = 0
    For i = 0 To 3
        fired(i) = False
        thundered(i) = False
    Next
    chimed = False: treasured = False: creaked = False: hopped = False
    IslandRise 0, 0
    ChestAct 0
    Marshmallows -1
    Lightning 0, 0
    lastFlash = -1
    StopAllSound
End Sub

' FlashEnv is a lightning's brightness d seconds after its start: a sharp rise, a flickering fall.
Function FlashEnv(d As Double) As Double
    If d < 0 Then Return 0
    If d < 0.05 Then Return d / 0.05
    Return Exp(-(d - 0.05) * 6.5) * (0.82 + 0.18 * Sin(d * 70))
End Function

' Lightnings runs the strikes of this line and returns the strongest flash; the thunder follows 0.45 s later.
Function Lightnings(ln As Integer, lt As Double) As Double
    Dim i As Integer
    Dim f, m As Double
    For i = 0 To 3
        If ln = evLine(i) AndAlso lt >= evT(i) Then
            f = FlashEnv(lt - evT(i)) * evAmp(i)
            If f > m Then
                m = f
                Lightning evX(i), f
            End If
            If Not fired(i) Then
                fired(i) = True
                shake = Max(shake, evAmp(i))
            End If
            If Not thundered(i) AndAlso lt >= evT(i) + 0.45 Then
                thundered(i) = True
                Thunder backdrop
            End If
        End If
    Next
    If m <= 0.01 Then Lightning 0, 0
    Return m
End Function

' RunCues sets every act for this frame. ln is the line (0 before and after the tale), lt the seconds since it began,
' fin the seconds since the finale began (negative before it).
Public Sub RunCues(ln As Integer, lt As Double, fin As Double, dt As Double, t As Double)
    Dim ts, tr, tm, tl, rate As Double
    tm = 0: tl = 1: ts = 0.08: tr = 0
    If ln = 2 Then
        ts = 0.7: tm = 0.3: tr = Ease((lt - 0.8) / 2) * 0.45
    ElseIf ln = 3 Then
        ts = 1: tr = 1
        If lt > 1.5 Then tm = 1 Else tm = 0.55
        If lt > 1.7 AndAlso lt < 2.5 Then tl = Max(0.0, Sin(lt * 43) * Sin(lt * 17) * 0.8)
        If lt >= 2.5 Then tl = 0
    ElseIf ln = 4 Then
        ts = 0.22: tr = 0.5: tm = 1: tl = 0
    ElseIf ln = 5 Then
        ts = 0.3: tm = 1: tl = 0
    ElseIf ln = 6 Then
        ts = 0.15
        If lt > 1.2 Then tm = 0.3 Else tm = 1
        If lt <= 1.2 Then tl = 0
    ElseIf ln = 0 AndAlso fin >= 0 Then
        tm = 0.3
    ElseIf ln = 0 Then
        tm = mood
    End If
    If ln = 1 AndAlso lt > 3.1 AndAlso Not hopped Then
        hopped = True
        ParrotHop
    End If
    storm = Approach(storm, ts, 0.9, dt)
    rainL = Approach(rainL, tr, 1.3, dt)
    mood = Approach(mood, tm, 1.1, dt)
    If tl > lampV Then rate = 1.6 Else rate = 14
    lampV = Approach(lampV, tl, rate, dt)
    flash = Lightnings(ln, lt)
    If flash <> lastFlash Then
        lastFlash = flash
        EntityEmissive backdrop, RGB(255, 255, 255), 0.85 + 2.8 * flash
    End If
    If ln >= 4 AndAlso (ln > 4 OrElse lt > 0.8) Then islandP = Min(1.0, islandP + dt / 3.6)
    If ln >= 5 AndAlso (ln > 5 OrElse lt > 0.8) Then chestA = Min(1.0, chestA + dt / 5.5)
    If ln >= 6 AndAlso lt > 0.4 Then mallT += dt
    If ln = 0 AndAlso fin >= 0 Then mallT += dt
    Acts t, dt, ln
End Sub

' Acts applies the acts: sea, island, rain, lantern, chest, marshmallows and their sounds.
Sub Acts(t As Double, dt As Double, ln As Integer)
    UpdateSea t, storm
    SeaFlash flash
    IslandRise islandP, t
    winGlow = Ease(islandP * 1.3 - 0.3)
    UpdateRain dt, rainL
    SetLantern lampV, t
    SwingLantern t, Min(1.0, storm * 0.9)
    ChestAct chestA
    If mallT >= 0 AndAlso mallT < 8 Then Marshmallows mallT
    If islandP > 0 AndAlso Not chimed Then
        chimed = True
        Chime
    End If
    If chestA > 0.2 AndAlso Not creaked Then
        creaked = True
        Creak
    End If
    If chestA > 0.55 AndAlso Not treasured Then
        treasured = True
        Treasure backdrop
    End If
    If mallT > 0.3 AndAlso mallT < 4.6 Then
        plopT -= dt
        If plopT <= 0 Then
            Plop
            plopT = 0.18 + Frac01() * 0.3
        End If
    End If
    Wind ln >= 2 AndAlso ln <= 3
End Sub
