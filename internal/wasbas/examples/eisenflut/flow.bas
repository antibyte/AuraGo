' EISENFLUT - flow.bas: the moves between screens and worlds: the title stage, a briefing with the land
' calculation behind it, the start of a battle, booking a result and the sunrise of the ending.
Import state
Import maths
Import texts
Import ui
Import save
Import field
Import terrain
Import scene
Import sfx
Import music
Import fx
Import swarm
Import walkers
Import tank
Import mission
' Screens
Public Const V_LOAD = 0
Public Const V_TITLE = 1
Public Const V_MAP = 2
Public Const V_BRIEF = 3
Public Const V_SHOP = 4
Public Const V_OPTIONS = 5
Public Const V_BATTLE = 6
Public Const V_PAUSE = 7
Public Const V_RESULT = 8
Public Const V_DEFEAT = 9
Public Const V_ENDING = 10
Public Const V_CREDITS = 11
Public Const V_HELP = 12
Public Dim nextM, optFrom, shopFrom As Integer
Public Dim landReady, landShown As Boolean
Public Dim stageT, briefT As Double

Public Function SwarmBase(n As Integer) As Integer
    Dim qk() As Double = {0.5, 1.0, 1.7, 3.0}
    Return If(tiny, 32, CInt(n * qk(quality)))
End Function

' TitleStage furnishes the current land as a backdrop: the tank in front, the swarm above, walkers far off.
Public Sub TitleStage()
    FieldClear
    TankPlace 16, 38, 25 : plControl = False : bossOn = False : camMode = 1
    stageT = 0 : heat = 0 : SwarmSpawn SwarmBase(2600), 0, HeightAt(0, -60) + 60, -60 : WalkerNew W_STRIDER, -80, -130, 200, -110
    WalkerNew W_STRIDER, 120, -190, -220, -150 : MusicMode M_TITLE : UiGo V_TITLE
End Sub

' TitleStep runs the 26 second cycle of the sky writing and steers the slow camera.
Public Sub TitleStep()
    Dim before As Double = stageT : stageT += rdt
    Dim t As Double = stageT - 26 * Int(stageT / 26)
    Dim y As Double = HeightAt(0, -60) + 48
    If t < 0.1 OrElse before = 0 Then SwarmMood 4, 0, y + 6, -60, 17, "EISENFLUT"
    If t >= 11 AndAlso t - rdt < 11 Then
        SwarmMood 3, 0, y, -60, 110 : SfxUi X_HOP
    End If
    If t >= 15 AndAlso t - rdt < 15 Then SwarmMood 0, 0, y, -60, 110
    cmX = 0 : cmY = HeightAt(0, -60) + 32 : cmZ = -60 : cmDist = 148
    cmPitch = -5 + 3 * SinR(stageT * 0.11) : cmYaw = SinR(stageT * 0.24) * 9 : cmSpin = 0 : plDmg = 0
    plHull = plHullMax
End Sub

' BeginBrief starts the calculation of mission m's land and shows its briefing.
Public Sub BeginBrief(m As Integer)
    nextM = m
    landReady = False : landShown = False : FieldClear : TerrainStart MissionSetup(m)
    MusicMode M_BRIEF : UiGo V_BRIEF : uiFocus = 1 : briefT = 0 : SfxUi X_RADIO
    If voiceOn Then Speak MBrief(m), If(lang = 0, "de-DE", "en-US")
End Sub

Public Sub BeginBattle()
    StopSpeech
    MissionBegin
    UiGo V_BATTLE
End Sub

Public Sub GoMap()
    StopSpeech
    MusicMode M_TITLE : UiGo V_MAP
End Sub

' Book stores what a finished battle brought; a lost one still keeps half the metal.
Public Sub Book()
    Dim won As Boolean = msState = 2 : svStat(0) += kDrone
    svStat(1) += kWalker : svStat(2) += CInt(msTime) : svStat(3) += nShot : svStat(4) += nHit
    svMetal += If(won, scrap + msBonus, scrap \ 2)
    If won Then
        svMedal(mission) = Max(svMedal(mission), msMedal) : svBest(mission) = Max(svBest(mission), score)
        svOpen = Max(svOpen, Min(6, mission + 1))
    End If
    SaveGame
    UiGo If(won, V_RESULT, V_DEFEAT)
End Sub

' BeginShop parks the camera beside the tank; the panel takes the right half.
Public Sub BeginShop(back As Integer)
    shopFrom = back : plControl = False : camMode = 1 : cmDist = 13
    cmPitch = 13 : UiGo V_SHOP
End Sub

Public Sub ShopCamera()
    cmX = plX + rX * 3.4 : cmY = plY + 0.6 : cmZ = plZ + rZ * 3.4 : cmSpin = 16
    plDmg = 0
End Sub

' BeginEnding computes a calm morning desert; EndingStep lets the last drones fall as sparks over it.
Public Sub BeginEnding()
    landReady = False : landShown = False : FieldClear : TerrainStart MissionSetup(0)
    MusicMode M_WIN : UiGo V_ENDING : stageT = 0
End Sub

Public Sub EndingStep()
    If Not landShown Then
        landShown = True : SceneStart 0 : TankPlace 0, 190, 0 : plControl = False
        bossOn = False : SwarmSpawn SwarmBase(2400), 0, HeightAt(0, 0) + 75, -40 : SwarmMood 0, 0, HeightAt(0, 0) + 55, -40, 130
        camMode = 1 : cmYaw = 0
    End If
    Dim before As Double = stageT : stageT += rdt : cmX = 0 : cmZ = 20
    cmY = HeightAt(0, 20) + 14 + Min(stageT, 30.0) * 0.5 : cmDist = 175 + stageT * 1.5 : cmPitch = 6 : cmSpin = 1.6
    plDmg = 0
    If stageT > 6 AndAlso CInt(Int(stageT * 8)) <> CInt(Int(before * 8)) Then
        Dim x As Double = RnR(-90, 90)
        Dim z As Double = RnR(-130, 50)
        Dim y As Double = HeightAt(x, z) + RnR(30, 80)
        SwarmBlast x, y, z, 24 : Pop x, y, z, 0, -12, 0 : Spark x, y, z, 14, G_AMBER
    End If
End Sub

' LandStep calculates the next slice of the land, if any is pending.
Public Sub LandStep()
    If landReady Then Exit Sub
    landReady = TerrainWork()
End Sub
