' EISENFLUT - state.bas: constants and the state that several modules share. No logic and no imports.
Public Const SW = 1280
Public Const SH = 720
Public Const PI = 3.14159265358979
Public Const D2R = 0.0174532925199433
Public Const R2D = 57.2957795130823
Public Const WORLD = 480.0 ' half the side of the battlefield in metres
' Biomes, glow colours (columns of the glow palette), target kinds, structures, walkers, sounds, music.
Public Const B_DESERT = 0
Public Const B_ICE = 1
Public Const B_LAVA = 2
Public Const G_AMBER = 0
Public Const G_RED = 1
Public Const G_CYAN = 2
Public Const G_VIOLET = 3
Public Const G_GREEN = 4
Public Const G_WHITE = 5
Public Const G_ORANGE = 6
Public Const G_BLUE = 7
Public Const T_WALKER = 1
Public Const T_WEAK = 2 ' weak point: takes double damage and draws missiles first
Public Const T_STRUCT = 3
Public Const T_BOSS = 4
Public Const T_ARMOR = 5 ' stops shots without damage
Public Const S_RELAY = 1
Public Const S_GENERATOR = 2
Public Const S_FOUNDRY = 3
Public Const S_REACTOR = 4 ' friendly
Public Const S_OUTPOST = 5 ' friendly
Public Const W_STRIDER = 0
Public Const W_MORTAR = 1
Public Const W_GUARD = 2
Public Const W_SCORPION = 3
Public Const W_COLOSSUS = 4
Public Const X_GUN = 0
Public Const X_CANNON = 1
Public Const X_MISSILE = 2
Public Const X_NOVA = 3
Public Const X_POP = 4 ' one drone bursts
Public Const X_BOOM = 5
Public Const X_BIGBOOM = 6
Public Const X_HURT = 7
Public Const X_SHIELD = 8
Public Const X_STEP = 9 ' heavy foot
Public Const X_PLASMA = 10
Public Const X_BEAM = 11
Public Const X_LOCK = 12
Public Const X_HOP = 13
Public Const X_UI = 14
Public Const X_UIOK = 15
Public Const X_UINO = 16
Public Const X_RADIO = 17
Public Const X_ROAR = 18
Public Const X_ALARM = 19
Public Const X_PICKUP = 20
Public Const M_NONE = 0
Public Const M_TITLE = 1
Public Const M_BRIEF = 2
Public Const M_BATTLE = 3
Public Const M_BOSS = 4
Public Const M_WIN = 5
Public Const M_LOSE = 6

' Run and options. tiny is the small deterministic world of the headless runs (F9 held at the start).
Public Dim tiny As Boolean
Public Dim dt As Double = 0.0166667 ' game seconds of this frame, slow motion included, at most 0.05
Public Dim rdt As Double = 0.0166667 ' real seconds of this frame
Public Dim gt As Double ' game time of the mission
Public Dim rt As Double ' real time since the start
Public Dim slowT As Double ' seconds of slow motion left
Public Dim quality As Integer = 2 ' 0 low, 1 medium, 2 high, 3 ultra
Public Dim lang As Integer ' 0 Deutsch, 1 English
Public Dim hard As Integer = 1 ' 0 easy, 1 normal, 2 hard
Public Dim vMusic As Double = 0.7
Public Dim vSfx As Double = 0.8
Public Dim voiceOn As Boolean = True
Public Dim aimSpeed As Double = 1.0
Public Dim flipY As Boolean
Public Dim biome, mission As Integer

' Camera, written by tank.bas (CameraStep). f is forward, r right, u up.
Public Dim cam As Integer
Public Dim camX, camY, camZ As Double
Public Dim fX, fY, rX, rY, rZ, uX, uY, uZ As Double
Public Dim fZ As Double = -1
Public Dim camFov As Double = 62
Public Dim camMode As Integer ' 0 follows the tank, 1 orbits cmX, cmY, cmZ at cmDist, 2 leaves the camera alone
Public Dim cmX, cmY, cmZ, cmDist, cmPitch, cmYaw, cmSpin As Double
Public Dim shake As Double
Public Dim prX, prY, prD As Double ' results of Project

' Player, written by tank.bas and arms.bas. Others hurt the player with HurtPlayer (maths.bas).
Public Dim plX, plY, plZ, plVX, plVY, plVZ, plYaw, plSpeed As Double
Public Dim plHull, plHullMax, plShield, plShieldMax, plEnergy As Double
Public Dim plAlive, plControl As Boolean
Public Dim plDmg, plHitX, plHitZ As Double ' damage waiting for TankStep and where it came from
Public Dim hurtT As Double ' 1 right after a hit, falls to 0
Public Dim curX As Double = 640 ' crosshair in pixels
Public Dim curY As Double = 330
Public Dim aimX, aimY, aimZ As Double ' world point under the crosshair
Public Dim aimHot As Boolean ' the crosshair is on an enemy
Public Dim wpHeat, wpCannon, wpMissile, wpNova As Double ' gun heat 0-1; the others 0-1, 1 is ready
Public Dim lockN As Integer
Public Dim lockX(15), lockY(15), lockZ(15) As Double
Public Dim up(5) As Integer ' upgrade levels 0-3: hull, shield, gun, cannon, missiles, engine

' Targets that shots can hit. The owner keeps its slot, moves it every frame and collects tgDmg.
Public Const TGMAX = 159
Public Dim tgKind(TGMAX), tgGen(TGMAX) As Integer
Public Dim tgX(TGMAX), tgY(TGMAX), tgZ(TGMAX), tgR(TGMAX), tgDmg(TGMAX) As Double

' Boss bar, statistics and requests.
Public Dim bossOn As Boolean
Public Dim bossHp As Double ' 0-1
Public Dim bossKind As Integer ' W_SCORPION, W_COLOSSUS, or 9 for the queen
Public Dim expoBase As Double = 1 ' the exposure of the scene; flashes work on top of it
Public Dim score, combo, scrap, kDrone, kWalker, nShot, nHit As Integer
Public Dim comboT As Double
Public Dim heat As Double ' how intense the battle is, 0-1, drives the music
Public Dim reqKind(15) As Integer ' walkers that structures and bosses ask for, taken by mission.bas
Public Dim reqX(15), reqZ(15) As Double
Public Dim reqN As Integer
Public Dim flN As Integer ' flat building sites that the terrain must respect
Public Dim flX(23), flZ(23), flR(23) As Double

' Engine room: milliseconds per system (smoothed) and object counts.
Public Const L_SWARM = 0
Public Const L_LEGS = 1
Public Const L_FIGHT = 2
Public Const L_LAND = 3
Public Const L_MESH = 4
Public Const L_DRAW = 5
Public Const L_HUD = 6
Public Dim sysMs(7), lapT As Double
Public Dim nTri As Integer ' triangles built this frame

' The glow of the field. SceneQuality applies a changed quality to glow and shadows.
Dim blA, blB, blC As Double

Public Sub Bloom(a As Double, b As Double, Optional c As Double = 0.85)
    blA = a : blB = b : blC = c : SceneQuality
End Sub

Public Sub SceneQuality()
    WorldShadows quality > 0 : WorldBloom If(quality > 0, blA, 0.0), blB, blC
End Sub
