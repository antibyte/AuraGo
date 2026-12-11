' Physics drop test for the real runtime (P6 Part 0 section 8.1, exit 3).
' Twenty unit boxes, turned differently and hung at three heights, fall onto
' a static floor. Each frame steps the Rapier world by 1/60 s. The program
' counts the contact starts, the contacts with the floor and the fastest
' impact. It stops once every box has slept or moved slower than REST_SPEED
' for QUIET_FRAMES frames in a row, then prints those numbers and every box
' position in millimetres. scripts/test-wasbas.mjs runs it twice in one Node
' process and compares both runs.

Const BOX_COUNT = 20
Const MAX_FRAMES = 590
Const REST_SPEED = 0.05
Const QUIET_FRAMES = 10
Const SPACING = 2

Dim boxes(BOX_COUNT - 1) As Integer
Dim floorBox, i, c, frameNo, quiet, contacts, floorHits As Integer
Dim settledAt As Integer = -1
Dim fastest As Double

' AtRest reports whether every box sleeps or moves slower than REST_SPEED.
Function AtRest() As Boolean
    Dim k As Integer
    Dim vx, vy, vz As Double
    For k = 0 To BOX_COUNT - 1
        If Not BodySleeping(boxes(k)) Then
            vx = VelocityX(boxes(k))
            vy = VelocityY(boxes(k))
            vz = VelocityZ(boxes(k))
            If Sqr(vx * vx + vy * vy + vz * vz) >= REST_SPEED Then Return False
        End If
    Next
    Return True
End Function

' The floor: a 30 x 1 x 30 m slab whose top face lies at y = 0.
floorBox = CreateCube()
ScaleEntity floorBox, 30, 1, 30
PositionEntity floorBox, 0, -0.5, 0
AddBody floorBox, "static", "box"

' A 5 x 4 grid of boxes, 2 m apart and 2 to 4 m up. Neighbours differ in
' height, so no two boxes touch before they land.
For i = 0 To BOX_COUNT - 1
    boxes(i) = CreateCube()
    PositionEntity boxes(i), (i Mod 5) * SPACING - 4, 2 + (i Mod 3), (i \ 5) * SPACING - 3
    RotateEntity boxes(i), (i * 17) Mod 40, (i * 29) Mod 90, (i * 11) Mod 30
    AddBody boxes(i), "dynamic", "box", 1
    BodyMaterial boxes(i), 0.6, 0.1
    BodyDamping boxes(i), 0.05, 0.05
Next

For frameNo = 1 To MAX_FRAMES
    PhysicsStep 1 / 60
    For c = 0 To CollisionCount() - 1
        contacts += 1
        If CollisionSpeed(c) > fastest Then fastest = CollisionSpeed(c)
        If CollisionA(c) = floorBox Or CollisionB(c) = floorBox Then floorHits += 1
    Next
    If AtRest() Then
        quiet += 1
    Else
        quiet = 0
    End If
    If quiet >= QUIET_FRAMES Then
        settledAt = frameNo
        Exit For
    End If
    Flip
Next

Print "contacts " & contacts
Print "floor hits " & floorHits
Print "fastest " & CLng(fastest * 1000)
If settledAt > 0 Then
    Print "settled " & settledAt
Else
    Print "not settled"
End If
For i = 0 To BOX_COUNT - 1
    Print "box " & i & " " & CLng(EntityX(boxes(i)) * 1000) & " " & CLng(EntityY(boxes(i)) * 1000) & " " & CLng(EntityZ(boxes(i)) * 1000)
Next
