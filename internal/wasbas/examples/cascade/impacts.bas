' impacts.bas - how the physics sounds and looks: positional clacks and knocks from the contact
' starts (volume from the closing speed, CR-D1), dust where dominoes strike, the gong finale with
' its sparks and the marble pour, the roll of moving marbles, and marbles dropped by a click
Import layout
Import scene

Public Const MAXSND = 12
Public Dim voices As Integer
Public Dim shake As Double
Public Dim finaleAt As Double = -1
Dim clack(2) As Integer
Dim knock, rolls, released, poolNext, rollAt, puffs As Integer
Dim nextRoll(80) As Double
Dim rollGate As Double
Dim sparksOff As Boolean

' LoadSounds loads the five generated sounds of assets/ (P6 F2) once.
Public Sub LoadSounds()
    clack(0) = LoadSound("assets/clack1.wav")
    clack(1) = LoadSound("assets/clack2.wav")
    clack(2) = LoadSound("assets/clack3.wav")
    knock = LoadSound("assets/knock.wav")
    rolls = LoadSound("assets/roll.wav")
End Sub

' ResetImpacts starts a new run of the course.
Public Sub ResetImpacts()
    Dim i As Integer
    For i = 0 To 80
        nextRoll(i) = 0
    Next
    finaleAt = -1
    released = 0
    poolNext = 0
    rollAt = 0
    rollGate = 0
    shake = 0
    sparksOff = False
End Sub

' KindOf sorts a contact's handle: 1 domino, 2 marble, 3 gong, 4 floor, 0 another static part.
' The dominoes and the marbles were made in one block of handles each.
Function KindOf(h As Integer) As Integer
    If h >= domEnt(0) AndAlso h <= domEnt(domCount - 1) Then Return 1
    If h >= marbleFirst AndAlso h <= marbleLast Then Return 2
    If h = gong Then Return 3
    If h = floorE Then Return 4
    Return 0
End Function

' Voice plays snd at entity e, louder with the closing speed sp.
Sub Voice(snd As Integer, e As Integer, sp As Double, pitch As Double)
    EmitSound snd, e, Min(1.6, 0.1 + sp * 0.32), pitch
    voices += 1
End Sub

' Puff raises n dust motes at the foot of entity e, at most three puffs a frame.
Sub Puff(e As Integer, n As Integer)
    If puffs >= 3 Then Exit Sub
    PositionEntity dust, EntityX(e), 0.05, EntityZ(e)
    EmitBurst dust, n
    puffs += 1
End Sub

' StartFinale rings the gong: a deep double knock, a fountain of sparks and a short camera shake.
Sub StartFinale(st As Double)
    finaleAt = st
    EmitSound knock, gong, 2.4, 0.42
    EmitSound clack(0), gong, 1.4, 0.5
    voices += 2
    EmitterRate sparks, 700, 1.6
    shake = 1
End Sub

' HandleImpacts voices the contact starts of the last PhysicsStep, at most MAXSND - 2 a frame (the
' rolls keep two) and none below 0.35 m/s. A domino on the floor thuds lower and raises dust.
Public Sub HandleImpacts(st As Double)
    Dim i, a, b, ka, kb, e As Integer
    Dim sp As Double
    voices = 0
    puffs = 0
    For i = 0 To CollisionCount() - 1
        sp = CollisionSpeed(i)
        If sp > 0.35 AndAlso voices < MAXSND - 2 Then
            a = CollisionA(i)
            b = CollisionB(i)
            ka = KindOf(a)
            kb = KindOf(b)
            If ka = 3 OrElse kb = 3 Then
                If finaleAt < 0 Then
                    StartFinale st
                Else
                    Voice knock, gong, sp, 0.5
                End If
            ElseIf ka = 2 OrElse kb = 2 Then
                e = a
                If ka <> 2 Then e = b
                Voice knock, e, sp, 0.85 + NextRandom(36) / 100
            ElseIf ka = 1 OrElse kb = 1 Then
                e = a
                If ka <> 1 Then e = b
                If ka = 4 OrElse kb = 4 Then
                    Voice clack(NextRandom(3)), e, sp * 0.8, 0.72 + NextRandom(16) / 100
                    Puff e, 6
                Else
                    Voice clack(NextRandom(3)), e, sp, 0.9 + NextRandom(26) / 100
                    If sp > 1 Then Puff e, 2
                End If
            End If
        End If
    Next
End Sub

' UpdateFinale runs the finale clock: the gong flashes gold (a 0.08 s attack, peak luminance 2.6) and settles to a warm glow, the sparks
' stop after 1.8 s, the lantern lights, and from 0.8 s on the tray marbles get a push towards ramp B,
' 40 a second. A broken chain still gets its finale at 50 s.
Public Sub UpdateFinale(st As Double, dt As Double)
    Dim t As Double
    shake = Max(0.0, shake - dt * 1.8)
    If finaleAt < 0 AndAlso st > 50 Then StartFinale st
    If finaleAt < 0 Then Exit Sub
    t = st - finaleAt
    If t < 3 Then
        EntityEmissive gong, RGB(255, 175, 70), 1.2 + 3.8 * Min(1.0, t / 0.08) * Max(0.0, 1 - Max(0.0, t - 0.08) / 2.42)
        EntityEmissive lantern, RGB(255, 196, 120), 1.2 + Min(4.8, t * 6)
    End If
    If t > 1.8 AndAlso Not sparksOff Then
        EmitterRate sparks, 0, 1.6
        sparksOff = True
    End If
    Do While released < TRAY AndAlso released < CInt(Int((t - 0.8) * 40))
        ApplyImpulse trayM(released), -Sin(towerYaw * D2R) * 0.9, 0, -Cos(towerYaw * D2R) * 0.9
        released += 1
    Loop
End Sub

' UpdateRolls looks at six marbles a frame and restarts the two-second roll sound on one that rolls
' faster than 0.45 m/s: once per 1.85 s per marble, one start per 0.22 s in all. Volume and pitch
' follow the speed at the start, because a playing voice keeps its settings.
Public Sub UpdateRolls(st As Double)
    Dim n, m As Integer
    Dim vx, vz, v As Double
    For n = 1 To 6
        rollAt = (rollAt + 1) Mod (marbleLast - marbleFirst + 1)
        m = marbleFirst + rollAt
        If hasBody(rollAt) AndAlso st >= nextRoll(rollAt) AndAlso st >= rollGate AndAlso voices < MAXSND Then
            vx = VelocityX(m)
            vz = VelocityZ(m)
            v = Sqr(vx * vx + vz * vz)
            If v > 0.45 Then
                EmitSound rolls, m, Min(1.2, v * 0.3), Min(1.5, 0.7 + v * 0.12)
                voices += 1
                nextRoll(rollAt) = st + 1.85
                rollGate = st + 0.22
            End If
        End If
    Next
End Sub

' ReleaseStarter gives the steel ball its body and a nudge down ramp A; the lamp turns green with a
' click of the latch.
Public Sub ReleaseStarter()
    AddBody starter, "dynamic", "sphere", 3
    BodyMaterial starter, 0.4, 0.05
    BodyDamping starter, 0.25, 0.3
    ApplyImpulse starter, 0, 0, -1.2
    hasBody(0) = True
    bodyCount += 1
    EntityColor lamp, RGB(10, 50, 20)
    EntityEmissive lamp, RGB(60, 255, 120), 4
    EmitSound clack(2), lamp, 0.5, 1.7
End Sub

' DropMarble lets the next of the 16 spare marbles fall from 2.4 m above x, y, z; the oldest drop
' comes back first. A marble gets its body on its first drop.
Public Sub DropMarble(x As Double, y As Double, z As Double)
    Dim m As Integer = poolM(poolNext)
    PositionEntity m, x, y + 2.4, z
    ShowEntity m
    If Not hasBody(m - marbleFirst) Then
        AddBody m, "dynamic", "sphere", 1
        BodyMaterial m, 0.5, 0.35
        BodyDamping m, 0.35, 0.4
        hasBody(m - marbleFirst) = True
        bodyCount += 1
    End If
    SetVelocity m, 0, -1.5, 0
    poolNext = (poolNext + 1) Mod POOL
End Sub
