' Phase Rift — entities.bas: 3D pools (enemies, gates, bolts, Rapier shards, particle emitters).
Import state
Import world
Import audio

Public Dim ePivot(7), eCore(7), eRing(7), ePhase(7), eKind(7), eHP(7) As Integer
Public Dim eX(7), eY(7), eZ(7), eFireT(7), eSX(7), eSY(7) As Double
Public Dim eAlive(7), eOnScreen(7) As Boolean

Public Dim gEnt(3), gInner(3), gPhase(3) As Integer
Public Dim gX(3), gY(3), gZ(3), gSX(3), gSY(3) As Double
Public Dim gPassed(3), gOnScreen(3) As Boolean

Public Dim reqOrbX(7), reqOrbY(7) As Double
Public Dim reqOrbPhase(7) As Integer
Public Dim reqOrbCount As Integer

Public Dim bEnt(11), bPhase(11), bNext As Integer
Public Dim bX(11), bY(11), bZ(11), bVX(11), bVY(11), bVZ(11), bLife(11) As Double

Public Dim shEnt(19), shNext As Integer
Public Dim shLife(19) As Double
Dim emSolar, emVoid As Integer

Public Sub EmitBurstAt(p As Integer, x As Double, y As Double, z As Double, count As Integer)
    Dim em As Integer = emSolar
    If p = 1 Then em = emVoid
    PositionEntity em, Q(x), Q(y), Q(z)
    EmitBurst em, count
End Sub

Public Sub BurstShards(x As Double, y As Double, z As Double, p As Integer, count As Integer)
    Dim k, s As Integer
    Dim vx, vy, vz As Double
    For k = 1 To count
        s = shEnt(shNext)
        shLife(shNext) = 3.2
        shNext = (shNext + 1) Mod MAX_SHARDS
        PositionEntity s, Q(x + (NextRandom(100) - 50) / 100.0), Q(y + NextRandom(60) / 100.0), Q(z)
        RotateEntity s, NextRandom(360), NextRandom(360), NextRandom(360)
        EntityColor s, PhasePrimary(p)
        EntityEmissive s, PhaseAccent(p), 1.8
        ShowEntity s
        vx = (NextRandom(140) - 70) / 10.0
        vy = 3.5 + NextRandom(80) / 10.0
        vz = -4.0 + (NextRandom(100) - 50) / 10.0
        SetVelocity s, Q(vx), Q(vy), Q(vz)
        ApplyImpulse s, Q((NextRandom(40) - 20) / 10.0), 1.2, Q((NextRandom(40) - 20) / 10.0)
    Next
End Sub

Public Sub SpawnEnemy(idx As Integer, zPos As Double)
    eAlive(idx) = True
    eKind(idx) = NextRandom(3)
    ePhase(idx) = NextRandom(2)
    eHP(idx) = 2 + Min(3, wave \ 3)
    eX(idx) = (NextRandom(700) - 350) / 100.0
    eY(idx) = 1.6 + NextRandom(340) / 100.0
    eZ(idx) = zPos
    eFireT(idx) = 0.8 + NextRandom(120) / 100.0
    EntityColor eCore(idx), PhasePrimary(ePhase(idx))
    EntityEmissive eCore(idx), PhasePrimary(ePhase(idx)), 1.6
    EntityColor eRing(idx), PhaseAccent(ePhase(idx))
    EntityEmissive eRing(idx), PhaseAccent(ePhase(idx)), 2.2
    EntityWireframe eRing(idx), ePhase(idx) = 1
    ShowEntity ePivot(idx)
End Sub

Public Sub ResetGate(idx As Integer, zPos As Double)
    gPhase(idx) = (idx + NextRandom(2)) Mod 2
    gX(idx) = (NextRandom(560) - 280) / 100.0
    gY(idx) = 1.8 + NextRandom(240) / 100.0
    gZ(idx) = zPos
    gPassed(idx) = False
    EntityColor gEnt(idx), PhasePrimary(gPhase(idx))
    EntityEmissive gEnt(idx), PhasePrimary(gPhase(idx)), 2.0
    EntityColor gInner(idx), PhaseAccent(gPhase(idx))
    EntityEmissive gInner(idx), PhaseAccent(gPhase(idx)), 1.4
    EntityWireframe gEnt(idx), gPhase(idx) = 1
End Sub

Public Sub InitEntities()
    Dim i As Integer
    emSolar = CreateEmitter(600, 0)
    EmitterRate emSolar, 0, 0.85
    EmitterMotion emSolar, 11.0, 180.0, 0, -9.0, 0
    EmitterLook emSolar, RGB(255, 220, 90), RGB(60, 230, 255), 0.36, 0.04

    emVoid = CreateEmitter(600, 0)
    EmitterRate emVoid, 0, 0.85
    EmitterMotion emVoid, 12.0, 180.0, 0, -6.0, 0
    EmitterLook emVoid, RGB(255, 70, 220), RGB(140, 90, 255), 0.38, 0.04

    For i = 0 To MAX_ENEMIES - 1
        ePivot(i) = CreatePivot()
        If i Mod 3 = 0 Then
            eCore(i) = CreateCone(8)
        ElseIf i Mod 3 = 1 Then
            eCore(i) = CreateCube()
        Else
            eCore(i) = CreateSphere(10)
        End If
        ScaleEntity eCore(i), 1.05, 1.05, 1.05
        EntityFlat eCore(i), True
        EntityPBR eCore(i), 0.5, 0.25
        EntityPickable eCore(i), True
        EntityParent eCore(i), ePivot(i), False

        eRing(i) = CreateTorus(0.14, 18)
        ScaleEntity eRing(i), 1.85, 1.85, 1.85
        EntityPBR eRing(i), 0.7, 0.2
        EntityParent eRing(i), ePivot(i), False
        HideEntity ePivot(i)
    Next

    For i = 0 To MAX_GATES - 1
        gEnt(i) = CreateTorus(0.12, 24)
        ScaleEntity gEnt(i), 3.4, 3.4, 1.0
        EntityPBR gEnt(i), 0.6, 0.2
        EntityPickable gEnt(i), False
        gInner(i) = CreateCylinder(18)
        ScaleEntity gInner(i), 2.7, 0.08, 2.7
        RotateEntity gInner(i), 90, 0, 0
        EntityAlpha gInner(i), 0.26
        EntityParent gInner(i), gEnt(i), False
        ResetGate i, -45.0 - i * 42.0
    Next

    For i = 0 To MAX_BOLTS - 1
        bEnt(i) = CreateCylinder(8)
        ScaleEntity bEnt(i), 0.14, 1.6, 0.14
        RotateEntity bEnt(i), 90, 0, 0
        EntityEmissive bEnt(i), RGB(80, 240, 255), 2.6
        EntityPickable bEnt(i), False
        HideEntity bEnt(i)
    Next

    For i = 0 To MAX_SHARDS - 1
        If i Mod 2 = 0 Then shEnt(i) = CreateCube() Else shEnt(i) = CreateCone(6)
        ScaleEntity shEnt(i), 0.36, 0.36, 0.36
        PositionEntity shEnt(i), 0, -15.0 - i, -10.0
        EntityFlat shEnt(i), True
        EntityPBR shEnt(i), 0.55, 0.25
        AddBody shEnt(i), "dynamic", "box", 0.6
        BodyMaterial shEnt(i), 0.35, 0.68
        BodyDamping shEnt(i), 0.18, 0.18
        HideEntity shEnt(i)
        bodyCount += 1
    Next
End Sub
