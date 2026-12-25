' EISENFLUT - mission.bas: the six scripted missions. MissionSetup names biome and building fdN before the land
' is calculated, MissionBegin fills it, MissionStep runs triggers, waves, radio, boss entrances and the outcome.
' Call MissionStep right before TankStep (it scales pending damage) and MissionScale after the weapons.
Import state
Import maths
Import texts
Import save
Import field
Import radio
Import terrain
Import scene
Import sfx
Import music
Import swarm
Import structs
Import queen
Import walkers
Import arms
Import tank
Public Dim msState As Integer ' 1 running, 2 won, 3 lost
Public Dim msDone, msTotal, msLeak, msMedal, msBonus, msHint As Integer
Public Dim msTime, msEnd, cineT As Double
Public Dim cineName, cineSub As String
Public Dim mkN As Integer
Public Dim mkX(11), mkZ(11) As Double
Dim msPhase, grpN, carN, col, flags, lastLeft, seenN As Integer : Dim nextWave, trigger, fromX, fromZ As Double
Dim stId(7), grp(7), car(7), carGone(7) As Integer

Public Sub MissionBegin()
    Dim i As Integer : SceneStart mission : FieldClear
    For i = 0 To fdN - 1
        stId(i) = StructNew(fdK(i), fdX(i), fdZ(i))
    Next
    score = 0 : combo = 0 : scrap = 0 : kDrone = 0
    kWalker = 0 : nShot = 0 : nHit = 0 : reqN = 0
    plDmg = 0 : bossOn = False : gt = 0 : TankPlace 0, If(mission = 6, 300, 190), 0
    ArmsReset
    camMode = 0 : plControl = True : msState = 1 : msPhase = 0
    msTime = 0 : msLeak = 0 : msDone = 0
    msTotal = If(mission = 1, 3, If(mission = 2, 6, If(mission = 4, 150, If(mission = 6, 100, 4)))) : msHint = If(mission = 1, 1, 0)
    trigger = -1 : cineT = 0 : grpN = 0 : carN = 0
    col = -1 : flags = 0 : seenN = 0 : lastLeft = fdN
    nextWave = 8
    RadioReset
    Say mission
    If mission = 6 Then col = WalkerNew(W_COLOSSUS, 0, -300)
    Horde 500, -90, -60 : Horde 500, 110, -120
    MusicMode M_BATTLE : Print "MISSION "; mission; " START"
End Sub

' Once is True the first time bit b is asked for in a mission.
Function Once(b As Integer) As Boolean
    Dim bit As Integer = CInt(2 ^ b)
    If (flags And bit) <> 0 Then Return False
    flags = flags Or bit
    Return True
End Function

' Horde lets drones pour out above a point; without a wave they roam over the land.
Sub Horde(n As Integer, x As Double, z As Double)
    Dim qk() As Double = {0.6, 1.2, 2.0, 3.6}
    Dim dk() As Double = {0.75, 1.0, 1.3}
    SwarmSpawn If(tiny, n \ 40, CInt(n * qk(quality) * dk(hard))), x, HeightAt(x, z) + 45, z
End Sub

' Wave adds a horde and sends the flocks after the tank (or at the point when held).
Sub Wave(n As Integer, x As Double, z As Double, Optional held As Boolean = False)
    Horde n, x, z
    If held Then
        SwarmMood 2, fromX, HeightAt(fromX, fromZ) + 8, fromZ, 40
    Else
        SwarmMood 1, plX, plY + 6, plZ, 30
    End If
End Sub

' Boss sends a walker into the group that must die and, with a name, gives it an entrance.
Sub Boss(kind As Integer, x As Double, z As Double, Optional name As String = "", Optional subtitle As String = "")
    Dim i As Integer = WalkerNew(kind, x, z)
    If i >= 0 AndAlso grpN < 8 Then
        grp(grpN) = i : grpN += 1
        If name <> "" Then Intro WalkerX(i), WalkerZ(i), 46, name, subtitle
    End If
End Sub

' Intro points the camera at a newcomer for a few seconds behind letterbox bars.
Sub Intro(x As Double, z As Double, range As Double, name As String, subtitle As String)
    cineT = 3.6 : cineName = name : cineSub = subtitle : camMode = 1
    cmX = x : cmZ = z : cmY = HeightAt(x, z) + range * 0.18 : cmDist = range
    cmPitch = 9 : cmYaw = YawTo(x - plX, z - plZ) - 30 : cmSpin = 14 : plControl = False
    SfxUi X_ROAR : MusicMode M_BOSS
End Sub

Function GroupAlive() As Integer
    Dim i, n As Integer
    For i = 0 To grpN - 1
        If WalkerAlive(grp(i)) Then
            n += 1 : Mark WalkerX(grp(i)), WalkerZ(grp(i))
        End If
    Next
    Return n
End Function

Sub Mark(x As Double, z As Double)
    If mkN > 11 Then Exit Sub
    mkX(mkN) = x : mkZ(mkN) = z : mkN += 1
End Sub

' Buildings marks the standing enemy buildings of a kind, wakes their defenders as the tank comes near.
Sub Buildings(kind As Integer, sayId As Integer, defenders As Integer)
    Dim i As Integer
    Dim left As Integer = StructsLeft(kind)
    For i = 0 To fdN - 1
        If StructHp(stId(i)) <= 0 Then Continue For
        Mark StructX(stId(i)), StructZ(stId(i))
        If Dist3(fdX(i) - plX, 0, fdZ(i) - plZ) < 170 AndAlso Once(8 + i) Then Wave defenders, fdX(i), fdZ(i)
    Next
    msDone = msTotal - left
    If left < lastLeft AndAlso left > 0 Then Say sayId
    lastLeft = left
End Sub

' Script is the plot of the running mission.
Sub Script()
    Dim i As Integer : Dim tickle As Boolean = msTime >= nextWave
    If tickle Then nextWave = msTime + If(mission = 4, 17, 34)
    Dim a As Double = Hash2(CInt(msTime), mission, 9) * 2 * PI
    Select Case mission
        Case 1
            Buildings S_RELAY, 7, 500
            If tickle AndAlso msTime > 30 Then Wave 300, plX + SinR(a) * 170, plZ + CosR(a) * 170
            If msPhase = 0 AndAlso msDone >= 3 Then
                msPhase = 1 : trigger = msTime + 5 : Say 24
            End If
            If msPhase = 1 AndAlso msTime >= trigger Then
                msPhase = 2
                Boss W_GUARD, 0, -200, TX("WÄCHTER", "GUARD"), TX("Schwerer Läufer der Schmiede", "Heavy walker of the foundry")
            End If
            If msPhase = 2 AndAlso GroupAlive() = 0 Then Finish True
        Case 2
            If carN < 6 AndAlso msTime >= 6 + (carN \ 2) * 48 Then
                For i = 0 To 1
                    car(carN) = WalkerNew(W_STRIDER, RnR(-120, 120) + i * 30, -330, RnR(-20, 20), 140) : carGone(carN) = 0
                    carN += 1
                Next
                Say 23 : Wave 600, RnR(-150, 150), -200
            End If
            Dim resolved As Integer = 0
            For i = 0 To carN - 1
                If carGone(i) = 0 Then
                    If Not WalkerAlive(car(i)) Then
                        carGone(i) = 1
                    ElseIf Dist3(WalkerX(car(i)), 0, WalkerZ(car(i)) - 140) < 42 Then
                        carGone(i) = 2 : msLeak += 1 : Say 18 : SfxUi X_ALARM
                    Else
                        Mark WalkerX(car(i)), WalkerZ(car(i))
                    End If
                End If
                If carGone(i) <> 0 Then resolved += 1
            Next
            msDone = resolved
            If tickle AndAlso msTime > 20 Then Wave 500, plX + SinR(a) * 180, plZ + CosR(a) * 180
            If msPhase = 0 AndAlso resolved >= 6 Then
                msPhase = 1 : Say 11
                Boss W_SCORPION, 0, -200, TX("SKORPION", "SCORPION"), TX("Jäger der Kolonne", "Hunter of the column")
            End If
            If msPhase = 1 AndAlso GroupAlive() = 0 Then Finish True
            If msLeak > 2 OrElse StructHp(stId(0)) <= 0 Then Finish False
        Case 3, 5
            Buildings If(mission = 3, S_GENERATOR, S_FOUNDRY), If(mission = 3, 19, 22), If(mission = 3, 600, 800)
            If tickle AndAlso msTime > 20 Then Wave 400, plX + SinR(a) * 180, plZ + CosR(a) * 180
            If msPhase = 0 AndAlso msDone >= 2 Then
                msPhase = 1 : Say If(mission = 3, 20, 11)
                If mission = 3 Then
                    Boss W_GUARD, -60, -180, TX("ZWEI WÄCHTER", "TWO GUARDS"), TX("Die Fabrik wehrt sich", "The factory fights back")
                    Boss W_GUARD, 60, -200
                Else
                    Boss W_SCORPION, 0, -180, TX("SKORPION", "SCORPION"), TX("Repariert und nachtragend", "Repaired and holding a grudge")
                    Boss W_GUARD, -90, -200 : Boss W_GUARD, 90, -200
                End If
            End If
            If msPhase = 1 AndAlso GroupAlive() = 0 AndAlso msDone >= msTotal Then Finish True
        Case 4
            fromX = 0 : fromZ = 40 : msDone = CInt(Int(Min(msTime, 150.0))) : Mark 0, 40
            If tickle Then Wave 550, SinR(a) * 230, 40 + CosR(a) * 230, Hash2(CInt(msTime), 1, 4) > 0.5
            If msTime > 30 + seenN * 40 AndAlso seenN < 3 Then
                seenN += 1 : Say 23 : WalkerNew W_STRIDER, SinR(a) * 250, -250, 0, 40
            End If
            If msTime > 75 AndAlso Once(1) Then Say 21
            If msTime > 90 AndAlso Once(2) Then
                QueenNew 0, -120 : Say 12
                Intro 0, -120, 70, TX("SCHWARMKÖNIGIN", "SWARM QUEEN"), TX("Sie ordnet die Flut", "She keeps the flood in order")
                cmY += 45
            End If
            Dim queen As Boolean = bossOn AndAlso bossHp > 0
            If msTime >= 150 AndAlso queen AndAlso Once(3) Then Say 26
            If StructHp(stId(0)) <= 0 Then Finish False
            If msTime >= 150 AndAlso Not queen Then Finish True
        Case Else
            Dim alive As Boolean = WalkerAlive(col)
            If alive Then Mark WalkerX(col), WalkerZ(col)
            msDone = 100 - CInt(If(alive, bossHp, 0.0) * 100)
            If alive AndAlso msPhase = 0 AndAlso (msTime > 28 OrElse Dist3(WalkerX(col) - plX, 0, WalkerZ(col) - plZ) < 260) Then
                msPhase = 1 : Say 13
                Intro WalkerX(col), WalkerZ(col), 120, TX("KOLOSS", "COLOSSUS"), TX("MUTTERS letzte Antwort", "MUTTER's last answer")
            End If
            If tickle Then Wave 700, plX + SinR(a) * 190, plZ + CosR(a) * 190
            If alive AndAlso bossHp < 0.66 AndAlso Once(4) Then
                Say 14 : slowT = 1.2 : Wave 900, WalkerX(col), WalkerZ(col)
            End If
            If alive AndAlso bossHp < 0.33 AndAlso Once(5) Then
                Say 15 : slowT = 1.2 : Wave 1200, WalkerX(col), WalkerZ(col) : WalkerNew W_STRIDER, plX - 150, plZ - 100
            End If
            If Not alive AndAlso msTime > 2 Then Finish True
    End Select
End Sub

' Finish ends the run; a win also books medal and bonus metal.
Sub Finish(won As Boolean)
    msState = If(won, 2, 3) : msEnd = 0 : plControl = False : Say If(won, 16, 17)
    MusicMode If(won, M_WIN, M_LOSE)
    If won Then
        slowT = 2.6 : msMedal = 1 + If(plHull >= plHullMax * 0.5, 1, 0) + If(msTime < 330, 1, 0) : msBonus = msMedal * 40
    End If
    Print "MISSION "; mission; If(won, " WON", " LOST")
End Sub

' Hints of the first mission: each waits until the player has done what it says.
Sub Hints(seenEngine As Boolean)
    If msHint = 0 Then Exit Sub
    If trigger < 0 AndAlso msHint = 1 Then trigger = 0
    Dim done As Boolean
    Select Case msHint
        Case 1: done = Dist3(plX, 0, plZ - 190) > 18
        Case 2: done = nShot > 25
        Case 3: done = wpCannon < 0.8
        Case 4: done = wpMissile < 0.8
        Case 5: done = wpNova < 0.5 AndAlso trigger = -2
        Case Else: done = seenEngine
    End Select
    If msHint = 5 AndAlso wpNova >= 1 Then trigger = -2
    If msHint = 5 AndAlso msTime > 150 Then done = True
    If done Then msHint = If(msHint >= 6, 0, msHint + 1)
    If done AndAlso msHint = 6 Then nextWave = Min(nextWave, msTime + 6)
End Sub

' MissionStep advances the plot by dt.
Public Sub MissionStep(seenEngine As Boolean)
    Dim dmg() As Double = {0.55, 1.0, 1.45}
    Dim i As Integer : RadioStep : plDmg *= dmg(hard)
    If msState <> 1 Then
        msEnd += rdt : plDmg = 0
        Exit Sub
    End If
    mkN = 0
    If cineT > 0 Then
        cineT -= rdt : plDmg = 0
        If cineT <= 0 Then
            camMode = 0 : plControl = True
        End If
    Else
        msTime += dt
    End If
    For i = 0 To reqN - 1
        WalkerNew reqKind(i), reqX(i), reqZ(i)
    Next
    reqN = 0 : Script : Hints seenEngine
    If msState <> 1 Then Exit Sub
    If plHull < plHullMax * 0.5 AndAlso Once(6) Then Say 8
    If plHull < plHullMax * 0.22 AndAlso Once(7) Then
        Say 9 : SfxUi X_ALARM
    End If
    If wpNova >= 1 AndAlso Once(20) Then Say 25
    If Not plAlive OrElse plHull <= 0 Then Finish False
    Dim h As Double = Min(swN / 2500.0, 0.45) + wkN * 0.07 + hurtT * 0.3 + If(bossOn, 0.5, 0.0)
    heat = Ease(heat, Clamp(h, 0, 1), 0.8)
End Sub

' MissionScale turns difficulty into hit points: it shrinks or grows the damage the weapons just dealt.
Public Sub MissionScale()
    Dim armour() As Double = {1.4, 1.0, 0.72}
    Dim i As Integer
    Dim cheat As Boolean = svDebug AndAlso KeyHit(KEY_F8)
    For i = 0 To TGMAX
        If tgKind(i) <> 0 Then
            tgDmg(i) *= armour(hard)
            If cheat AndAlso Not (mission = 2 AndAlso Dist3(tgX(i), 0, tgZ(i) - 140) < 20) AndAlso Not (mission = 4 AndAlso Dist3(tgX(i), 0, tgZ(i) - 40) < 20) Then tgDmg(i) += 100000
        End If
    Next
End Sub
