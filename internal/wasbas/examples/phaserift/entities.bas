' Phase Rift — entities.bas: 3D pools (enemies, gates, bolts, Rapier shards, particle emitters).
Import state
Import world
Import audio

Public Dim ePivot(7), eCore(7), eRing(7), ePhase(7), eKind(7), eHP(7) As Integer
Dim eShell(7) As Integer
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

Public Function IsDrone(hit As Integer, idx As Integer) As Boolean
    Return hit = eCore(idx) OrElse hit = eShell(idx) OrElse hit = eRing(idx)
End Function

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
        EntityEmissive s, PhasePrimary(p), 0.74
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
    eX(idx) = (NextRandom(1350) - 675) / 100.0
    eY(idx) = 1.6 + NextRandom(340) / 100.0
    eZ(idx) = zPos
    eFireT(idx) = 0.8 + NextRandom(120) / 100.0
    EntityColor eCore(idx), &H261932
    EntityEmissive eCore(idx), PhasePrimary(ePhase(idx)), 1.3
    EntityColor eRing(idx), &H090E1B
    EntityEmissive eRing(idx), PhasePrimary(ePhase(idx)), 1.15
    ShowEntity ePivot(idx)
End Sub

Public Sub ResetGate(idx As Integer, zPos As Double)
    gPhase(idx) = (idx + NextRandom(2)) Mod 2
    gX(idx) = (NextRandom(940) - 470) / 100.0
    gY(idx) = 3.48 + NextRandom(126) / 100.0
    gZ(idx) = zPos
    gPassed(idx) = False
    If gPhase(idx) = 0 Then
        ShowEntity gEnt(idx) : HideEntity gInner(idx)
    Else
        HideEntity gEnt(idx) : ShowEntity gInner(idx)
    End If
End Sub

' Twin swept blades surrounding a floating phase core.
Function DroneMesh() As Integer
    Dim m As Integer = CreateMesh()
    Dim side, a, b, c, d As Integer
    For side = -1 To 1 Step 2
        a = AddVertex(m, 0.42*side, 0.55, -0.5)
        b = AddVertex(m, 2.45*side, 0.92, 0.1)
        c = AddVertex(m, 0.74*side, -0.62, 0)
        d = AddVertex(m, 0.86*side, 0.06, 0.8)
        VertexColor m, a, &HECFAFF
        VertexColor m, b, &H76C7FF
        VertexColor m, c, &H15152F
        VertexColor m, d, &H575B8A
        If side < 0 Then
            AddTriangle m,a,b,d
            AddTriangle m,b,c,d
            AddTriangle m,c,b,a
            AddTriangle m,a,d,c
        Else
            AddTriangle m,d,b,a
            AddTriangle m,d,c,b
            AddTriangle m,a,b,c
            AddTriangle m,c,d,a
        End If
    Next
    Return m
End Function

Public Sub InitEntities()
    Dim i As Integer
    emSolar = CreateEmitter(600, 0)
    EmitterRate emSolar, 0, 0.85
    EmitterMotion emSolar, 11.0, 180.0, 0, -9.0, 0
    EmitterLook emSolar, RGB(255, 220, 90), RGB(60, 230, 255), 0.36, 0.04

    emVoid = CreateEmitter(600, 0)
    EmitterRate emVoid, 0, 0.85
    EmitterMotion emVoid, 12.0, 180.0, 0, -6.0, 0
    EmitterLook emVoid, &H44F6FF, &H295FFF, 0.38, 0.04

    For i = 0 To MAX_ENEMIES - 1
        ePivot(i) = CreatePivot()
        If i = 0 Then eShell(i) = DroneMesh() Else eShell(i) = CopyEntity(eShell(0))
        EntityParent eShell(i), ePivot(i), False
        If i Mod 3 = 0 Then
            eCore(i) = CreateCone(8)
        ElseIf i Mod 3 = 1 Then
            eCore(i) = CreateCube()
        Else
            eCore(i) = CreateSphere(10)
        End If
        ScaleEntity eCore(i), 1.12, 1.12, 1.12
        PositionEntity eCore(i), 0, 0, 0.32
        EntityFlat eCore(i), True
        EntityPBR eCore(i), 0.5, 0.25
        EntityPickable eCore(i), True
        EntityParent eCore(i), ePivot(i), False

        eRing(i) = CreateTorus(0.055, 6)
        ScaleEntity eRing(i), 2.1, 2.1, 0.8
        EntityPBR eRing(i), 0.7, 0.2
        EntityParent eRing(i), ePivot(i), False
        HideEntity ePivot(i)
    Next

    For i = 0 To MAX_GATES - 1
        gEnt(i) = CreateTorus(0.034, 36)
        ScaleEntity gEnt(i), 5.4, 5.4, 1
        EntityColor gEnt(i), &H2C0900
        EntityEmissive gEnt(i), &HFF7409, 1.72
        EntityPickable gEnt(i), False
        gInner(i) = CreateTorus(0.035, 4)
        ScaleEntity gInner(i), 7.1, 7.1, 1
        EntityColor gInner(i), &H00283E
        EntityEmissive gInner(i), &H05DCFF, 1.45
        EntityPickable gInner(i), False
    Next

    For i = 0 To MAX_BOLTS - 1
        bEnt(i) = CreateCylinder(8)
        ScaleEntity bEnt(i), 0.095, 2.4, 0.095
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
