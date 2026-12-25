' EISENFLUT: a complete 3D action game in one WasBas program. You fly the last hover tank against thousands of
' drones, each steered on its own, and walking machines whose legs find the ground. Land, models, textures,
' music and sounds are all made by this code; there are no asset files.
' Controls: mouse aims, WASD drives, Shift boosts, Space hops, left button gun, right button cannon, Q missiles,
' F nova, Tab engine room, Esc pause, M music. A gamepad works too. F9 held at the start: tiny test world.
Import state
Import maths
Import ui
Import save
Import flow
Import menu
Import kit
Import terrain
Import scene
Import sfx
Import music
Import fx
Import shots
Import swarm
Import structs
Import walkers
Import tank
Import hud
Import engine
Import mission

Screen 1280, 720
tiny = KeyDown(KEY_F9) : SaveLoad : KitInit : TerrainInit
SfxInit
MusicInit
FxInit
' the first slice of the land comes before the rest: HeightAt needs its arrays
MenuStart
LandStep
SwarmInit If(tiny, 128, 18000) : WalkersInit : TankInit : HudInit
Dim musicWas As Double = 0.7
Do Until appQuit
    rdt = Min(0.05, DeltaTime()) : dt = rdt
    If slowT > 0 Then
        dt = rdt * 0.3 : slowT -= rdt
    End If
    rt += rdt : nTri = 0 : lapT = Timer : LandStep
    Dim world As Integer = MenuWorld()
    If world = 1 Then
        gt += dt : SwarmStep : Lap L_SWARM : WalkersStep
        StructsStep
        Lap L_LEGS : MenuSim : TankStep : MissionScale
        ShotsStep
        FxStep
        Lap L_FIGHT : CraterStep : SceneStep : Lap L_LAND
    End If
    MusicStep
    SfxStep world = 1 AndAlso scr = V_BATTLE
    If world > 0 Then
        CameraStep
        SwarmDraw
        FxDraw
        Lap L_MESH : RenderWorld cam : Lap L_DRAW
    End If
    MenuStep
    Lap L_HUD
    If KeyHit(KEY_M) Then
        If vMusic > 0 Then
            musicWas = vMusic : vMusic = 0
        Else
            vMusic = musicWas
        End If
    End If
    Flip
Loop
StopSpeech
Print "BYE"
