' Phase Rift — combat.bas: 3D bolts, overdrive nova, gate surfing, CameraPick/Project & Rapier collisions.
Import state
Import world
Import entities
Import audio

Dim spawnTimer As Double = 0.4

Public Sub ResetFlight()
    Dim i As Integer
    For i = 0 To MAX_ENEMIES - 1
        eAlive(i) = False
        eOnScreen(i) = False
        HideEntity ePivot(i)
    Next
    For i = 0 To MAX_GATES - 1
        ResetGate i, -64 - i * 42
    Next
    For i = 0 To MAX_BOLTS - 1
        bLife(i) = 0
        HideEntity bEnt(i)
    Next
    For i = 0 To MAX_SHARDS - 1
        shLife(i) = 0
        HideEntity shEnt(i)
        PositionEntity shEnt(i), 0, -15 - i, -10
        SetVelocity shEnt(i), 0, 0, 0
    Next
    spawnTimer = 0.3
    reqOrbCount = 0 : bNext = 0 : shNext = 0
End Sub

Public Sub FireBolt()
    Dim b As Integer = bNext
    Dim aimWX, aimWY, dx, dy, dz, invLen As Double
    bNext = (bNext + 1) Mod MAX_BOLTS
    bLife(b) = 1.65
    bPhase(b) = phase
    bX(b) = shipWorldX
    bY(b) = shipWorldY
    bZ(b) = -6.65
    If lockIdx >= 0 AndAlso eAlive(lockIdx) Then
        dx = eX(lockIdx) - bX(b)
        dy = eY(lockIdx) - bY(b)
        dz = eZ(lockIdx) - bZ(b)
    Else
        aimWX = (aimX - 640.0) / 95.0
        aimWY = ClampD(1.2 + (620.0 - aimY) / 110.0, 0.5, 6.2)
        dx = aimWX - bX(b)
        dy = aimWY - bY(b)
        dz = -42.0
    End If
    invLen = 78.0 / Max(1.0, Sqr(dx * dx + dy * dy + dz * dz))
    bVX(b) = dx * invLen
    bVY(b) = dy * invLen
    bVZ(b) = dz * invLen
    EntityColor bEnt(b), PhaseAccent(phase)
    EntityEmissive bEnt(b), PhasePrimary(phase), 2.1
    PositionEntity bEnt(b), Q(bX(b)), Q(bY(b)), Q(bZ(b))
    ShowEntity bEnt(b)
    Dim pan As Double = (shipX - 640.0) / 640.0
    PlayFireSfx pan
End Sub

Public Sub TriggerOverdrive()
    Dim i As Integer
    Dim hitAny As Boolean
    If resonance < 100.0 Then Exit Sub
    resonance = 0.0
    overdriveT = 0.85
    shake = 0.9
    PlayOverdriveSfx
    Announce "Overdrive Nova"
    For i = 0 To MAX_ENEMIES - 1
        If eAlive(i) Then
            hitAny = True
            eAlive(i) = False
            HideEntity ePivot(i)
            kills += 1
            BumpCombo 2
            AddScore 300
            EmitBurstAt ePhase(i), eX(i), eY(i), eZ(i), 22
            BurstShards eX(i), eY(i), eZ(i), ePhase(i), 3
            If eOnScreen(i) Then SpawnPopup eSX(i), eSY(i) - 18, "NOVA +" & (300 * mult), PhaseAccent(phase)
        End If
    Next
    If Not hitAny Then AddScore 150
    wave = 1 + kills \ 6
    speed = Min(52.0, 32.0 + (wave - 1) * 2.2)
End Sub

Sub KillEnemy(i As Integer)
    eAlive(i) = False
    HideEntity ePivot(i)
    kills += 1
    wave = 1 + kills \ 6
    speed = Min(52.0, 32.0 + (wave - 1) * 2.2)
    BumpCombo 1
    AddScore 150
    resonance = Min(100.0, resonance + 8.0)
    shake = Max(shake, 0.42)
    PlayEnemyHitSfx ePivot(i), True
    EmitBurstAt ePhase(i), eX(i), eY(i), eZ(i), 18
    BurstShards eX(i), eY(i), eZ(i), ePhase(i), 4
    If eOnScreen(i) Then SpawnPopup eSX(i), eSY(i) - 16, "+" & (150 * mult), PhasePrimary(ePhase(i))
End Sub

Sub UpdatePhysicsShards(stepDt As Double)
    Dim i, a, b As Integer
    Dim sp As Double
    For i = 0 To MAX_SHARDS - 1
        If shLife(i) > 0 Then
            shLife(i) -= stepDt
            If shLife(i) <= 0 Then
                HideEntity shEnt(i)
                PositionEntity shEnt(i), 0, -15.0 - i, -10.0
                SetVelocity shEnt(i), 0, 0, 0
            End If
        End If
    Next
    PhysicsStep stepDt
    For i = 0 To CollisionCount() - 1
        sp = CollisionSpeed(i)
        If sp > 1.8 Then
            a = CollisionA(i)
            b = CollisionB(i)
            If a <> floorE Then PlayShardBounceSfx a, sp Else PlayShardBounceSfx b, sp
        End If
    Next
End Sub

Public Sub UpdateEntities(stepDt As Double)
    Dim i, j, picked, activeCount As Integer
    Dim dx, dy, dz, sx, sy As Double
    Dim nearest As Double = 150 * 150
    reqOrbCount = 0

    spawnTimer -= stepDt
    For i = 0 To MAX_ENEMIES - 1
        If eAlive(i) Then activeCount += 1
    Next
    If spawnTimer <= 0 AndAlso activeCount < Min(MAX_ENEMIES, 3 + wave) Then
        For i = 0 To MAX_ENEMIES - 1
            If Not eAlive(i) Then
                SpawnEnemy i, -79.0 - NextRandom(26)
                spawnTimer = Max(0.52, 1.05 - wave * 0.07)
                Exit For
            End If
        Next
    End If

    For i = 0 To MAX_GATES - 1
        gZ(i) += speed * stepDt
        If gZ(i) > 8.0 Then ResetGate i, gZ(i) - MAX_GATES * 42.0
        PositionEntity gEnt(i), Q(gX(i)), Q(gY(i)), Q(gZ(i))
        PositionEntity gInner(i), Q(gX(i)), Q(gY(i)), Q(gZ(i))
        If Not gPassed(i) AndAlso gZ(i) >= -6.5 Then
            gPassed(i) = True
            dx = shipWorldX - gX(i)
            dy = shipWorldY - gY(i)
            If (gPhase(i) = 0 AndAlso dx*dx+dy*dy <= 6.9) OrElse (gPhase(i) = 1 AndAlso Abs(dx)+Abs(dy) <= 3.46) Then
                If gPhase(i) = phase Then
                    gatesHit += 1
                    BumpCombo 2
                    AddScore 250
                    resonance = Min(100.0, resonance + 24.0)
                    PlayGateSfx gEnt(i), True
                    EmitBurstAt phase, gX(i), gY(i), gZ(i), 16
                    SpawnPopup shipX, shipY - 42, "PHASE GATE +" & (250 * mult), PhaseAccent(phase)
                    If gatesHit Mod 3 = 0 Then Announce "Phase Gate"
                Else
                    PlayGateSfx gEnt(i), False
                    SpawnPopup shipX, shipY - 42, "PHASE MISMATCH", RGB(255, 120, 120)
                End If
            End If
        End If
        If gZ(i) > -5.3 Then
            HideEntity gInner(i)
            HideEntity gEnt(i)
        End If
        CameraProject cam, Q(gX(i)), Q(gY(i)), Q(gZ(i))
        gSX(i) = ProjectedX()
        gSY(i) = ProjectedY()
        gOnScreen(i) = gZ(i) > -42 AndAlso Not gPassed(i) AndAlso gSX(i) >= 0 AndAlso gSX(i) <= SW AndAlso gSY(i) >= 0 AndAlso gSY(i) <= SH
    Next

    picked = CameraPick(cam, aimX, aimY)
    lockIdx = -1
    For i = 0 To MAX_ENEMIES - 1
        If eAlive(i) Then
            eZ(i) += speed * 0.55 * stepDt
            eX(i) += Sin(t * 1.8 + i * 1.7) * stepDt * 1.8
            PositionEntity ePivot(i), Q(eX(i)), Q(eY(i)), Q(eZ(i))
            RotateEntity ePivot(i), 0, 0, Q(18 * Sin(t*1.8 + i*1.7))
            RotateEntity eCore(i), Q(t * 60.0 + i * 25.0), Q(t * 95.0), 0
            RotateEntity eRing(i), Q(Sin(t*3)*16), 0, Q(t*35+i*40)

            CameraProject cam, Q(eX(i)), Q(eY(i)), Q(eZ(i))
            sx = ProjectedX()
            sy = ProjectedY()
            eSX(i) = sx
            eSY(i) = sy
            eOnScreen(i) = sx >= 20 AndAlso sx <= SW - 20 AndAlso sy >= 20 AndAlso sy <= SH - 40

            dx = sx - aimX : dy = sy - aimY
            If eOnScreen(i) AndAlso eZ(i) < -9 AndAlso (IsDrone(picked,i) OrElse dx*dx + dy*dy < nearest) Then
                nearest = dx*dx + dy*dy
                If IsDrone(picked,i) Then nearest = -1
                lockIdx = i
            End If

            eFireT(i) -= stepDt
            If eFireT(i) <= 0 AndAlso eZ(i) < -16.0 AndAlso eZ(i) > -95.0 Then
                eFireT(i) = Max(1.1, 2.5 - wave * 0.1)
                If reqOrbCount < 8 Then
                    If eOnScreen(i) Then
                        reqOrbX(reqOrbCount) = sx : reqOrbY(reqOrbCount) = sy
                    Else
                        reqOrbX(reqOrbCount) = 640.0 + eX(i) * 55.0 : reqOrbY(reqOrbCount) = 220.0 - (eY(i) - 2.6) * 35.0
                    End If
                    reqOrbPhase(reqOrbCount) = ePhase(i)
                    reqOrbCount += 1
                End If
            End If
            If eZ(i) > -6.0 Then
                eAlive(i) = False
                HideEntity ePivot(i)
            End If
        End If
    Next

    For i = 0 To MAX_BOLTS - 1
        If bLife(i) > 0 Then
            bLife(i) -= stepDt
            bX(i) += bVX(i) * stepDt
            bY(i) += bVY(i) * stepDt
            bZ(i) += bVZ(i) * stepDt
            PositionEntity bEnt(i), Q(bX(i)), Q(bY(i)), Q(bZ(i))
            For j = 0 To MAX_ENEMIES - 1
                If eAlive(j) Then
                    dx = bX(i) - eX(j)
                    dy = bY(i) - eY(j)
                    dz = bZ(i) - eZ(j)
                    If dx * dx + dy * dy + dz * dz < 4.8 Then
                        bLife(i) = 0
                        HideEntity bEnt(i)
                        If bPhase(i) = ePhase(j) Then eHP(j) -= 2 Else eHP(j) -= 1
                        If eHP(j) <= 0 Then
                            KillEnemy j
                        Else
                            PlayEnemyHitSfx ePivot(j), False
                            EmitBurstAt bPhase(i), bX(i), bY(i), bZ(i), 6
                        End If
                        Exit For
                    End If
                End If
            Next
            If bLife(i) <= 0 Then HideEntity bEnt(i)
        End If
    Next
    UpdatePhysicsShards stepDt
End Sub
