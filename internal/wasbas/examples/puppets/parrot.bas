' parrot.bas - Pepper the parrot: a green body with a yellow belly, a round head with a ringed eye, a big hooked beak
' with a hinged lower half, red and blue wing feathers and a long tail. She sits on a brass ring that hangs from the arch,
' tilts her head toward the captain, hops and flaps when she repeats a word, and at the end flies one loop out over
' the audience and around the camera. Her sound entity is the bird itself, so her voice moves with her.
Import util

Public Const PERX = 2.35
Public Const PERY = 1.4
Public Const PERZ = 1.35
Public Const FLYTIME = 5.8
Public Dim parrot As Integer
Public Dim flying As Boolean
Dim homing As Boolean
Dim homeT, homeX, homeY, homeZ As Double
Dim pBank, pHead, pBeak, pWL, pWR, pTail As Integer
Dim green As Integer = RGB(46, 178, 74)
Dim yellow As Integer = RGB(250, 198, 44)
Dim red As Integer = RGB(222, 42, 42)
Dim blue As Integer = RGB(38, 108, 224)
Dim hopT As Double = 9
Dim flyT, listenV, listenT, beakV As Double

' BuildParrot makes the bracket, the hanging brass ring with its perch bar, and the bird.
Public Sub BuildParrot()
    Dim e As Integer
    Dim brass As Integer = RGB(214, 164, 70)
    AimRod MakeRod(0.015, brass), PERX, 2.95, PERZ, PERX, PERY + 1.12, PERZ
    Tiny Mk(KRING, 0, PERX, PERY + 0.66, PERZ, 1.3, 1.3, 1.3, brass, 1, 0.34)
    e = Mk(KCYL, 0, PERX, PERY - 0.02, PERZ, 0.06, 0.5, 0.06, RGB(150, 100, 50), 0.1, 0.5)
    RotateEntity e, 90, 0, 0
    Tiny e
    parrot = Pivot(0, PERX, PERY, PERZ)
    ScaleEntity parrot, 0.95, 0.95, 0.95
    pBank = Pivot(parrot, 0, 0, 0)
    e = Mk(KSPHERE, pBank, 0, 0.36, 0, 0.36, 0.56, 0.34, green, 0, 0.42)
    e = Mk(KSPHERE, pBank, 0, 0.3, 0.1, 0.27, 0.42, 0.2, RGB(168, 218, 74), 0, 0.5)
    e = Mk(KCYL, pBank, -0.07, 0.03, 0.02, 0.05, 0.1, 0.05, RGB(240, 140, 40), 0, 0.6)
    e = Mk(KCYL, pBank, 0.07, 0.03, 0.02, 0.05, 0.1, 0.05, RGB(240, 140, 40), 0, 0.6)
    BuildParrotHead
    pTail = Pivot(pBank, 0, 0.14, -0.14)
    RotateEntity pTail, -28, 0, 0
    e = Mk(KSPHERE, pTail, 0, -0.3, 0, 0.1, 0.66, 0.05, red, 0, 0.45)
    e = Mk(KSPHERE, pTail, -0.06, -0.26, 0, 0.09, 0.56, 0.05, blue, 0, 0.45)
    RotateEntity e, 0, 0, -9
    e = Mk(KSPHERE, pTail, 0.06, -0.26, 0, 0.09, 0.56, 0.05, blue, 0, 0.45)
    RotateEntity e, 0, 0, 9
    pWL = BuildWing(-1)
    pWR = BuildWing(1)
    ResetParrot
End Sub

' BuildWing makes one wing on a shoulder pivot: a green base, a red covert and blue flight feathers.
Function BuildWing(sgn As Integer) As Integer
    Dim e As Integer
    Dim p As Integer = Pivot(pBank, sgn * 0.17, 0.52, -0.02)
    e = Mk(KSPHERE, p, sgn * 0.03, -0.22, 0, 0.09, 0.52, 0.3, green, 0, 0.42)
    e = Mk(KSPHERE, p, sgn * 0.06, -0.2, -0.01, 0.07, 0.3, 0.22, red, 0, 0.45)
    e = Mk(KSPHERE, p, sgn * 0.07, -0.46, -0.02, 0.07, 0.34, 0.2, blue, 0, 0.45)
    e = Mk(KSPHERE, p, sgn * 0.06, -0.4, -0.06, 0.06, 0.4, 0.16, yellow, 0, 0.45)
    Return p
End Function

' BuildParrotHead makes the head: crown tuft, two ringed eyes, white cheeks, the upper beak with its hook and the
' hinged lower beak.
Sub BuildParrotHead()
    Dim e, sgn As Integer
    pHead = Pivot(pBank, 0, 0.72, 0.04)
    e = Mk(KSPHERE, pHead, 0, 0, 0, 0.3, 0.3, 0.3, green, 0, 0.42)
    e = Mk(KSPHERE, pHead, 0, 0.12, -0.02, 0.18, 0.12, 0.2, red, 0, 0.5)
    For sgn = -1 To 1 Step 2
        e = Mk(KSPHERE, pHead, sgn * 0.1, 0.04, 0.1, 0.13, 0.13, 0.08, RGB(246, 246, 236), 0, 0.4)
        e = Mk(KSPHERE, pHead, sgn * 0.1, 0.04, 0.145, 0.085, 0.085, 0.03, RGB(250, 250, 250), 0, 0.2)
        e = Mk(KSPHERE, pHead, sgn * 0.1, 0.04, 0.162, 0.05, 0.05, 0.03, RGB(8, 8, 10), 0, 0.1)
        e = Mk(KSPHERE, pHead, sgn * 0.12, -0.05, 0.08, 0.09, 0.07, 0.08, yellow, 0, 0.5)
    Next
    e = Mk(KSPHERE, pHead, 0, -0.04, 0.17, 0.15, 0.17, 0.22, yellow, 0, 0.35)
    e = Mk(KCONE, pHead, 0, -0.15, 0.25, 0.1, 0.15, 0.1, RGB(236, 170, 30), 0, 0.35)
    RotateEntity e, 160, 0, 0
    pBeak = Pivot(pHead, 0, -0.1, 0.1)
    e = Mk(KSPHERE, pBeak, 0, -0.025, 0.08, 0.11, 0.07, 0.15, RGB(226, 150, 30), 0, 0.4)
End Sub

' ResetParrot puts the bird back on her perch.
Public Sub ResetParrot()
    flying = False
    homing = False
    flyT = 0
    hopT = 9
    PositionEntity parrot, PERX, PERY, PERZ
    RotateEntity parrot, 0, -32, 0
End Sub

' ParrotListen sets how much she tilts her head toward the captain (0-1); ParrotBeak opens the beak (0-1);
' ParrotHop makes her hop and flap once.
Public Sub ParrotListen(v As Double)
    listenT = v
End Sub

Public Sub ParrotBeak(v As Double)
    beakV = v
End Sub

Public Sub ParrotHop()
    hopT = 0
End Sub

Public Sub StartFlight()
    flying = True
    homing = False
    flyT = 0
End Sub

' ParrotHome sends the bird back to her ring at once from wherever she is (a restart or a language change in the
' middle of the flight): she glides home in 0.7 s and then sits.
Public Sub ParrotHome()
    If Not flying Then Exit Sub
    homing = True
    homeT = 0
    homeX = EntityX(parrot, True)
    homeY = EntityY(parrot, True)
    homeZ = EntityZ(parrot, True)
    flying = False
End Sub

' FlyPoint gives the flight's position at u (0-1): a loop of radius 2.2 around (0.3, 2.5, 3.5) out over the audience,
' reached from the perch and left back to it.
Sub FlyPoint(u As Double, ByRef x As Double, ByRef y As Double, ByRef z As Double)
    Dim a, r, s, ph, w As Double
    s = Ease(u)
    a = -0.8 + 2 * PI * s * 1.0
    ph = Ease(u * 6)
    w = Ease((1 - u) * 6)
    r = Lerp(2.6, 2.2, Min(ph, w))
    x = 0.3 + r * Cos(a + 0.0)
    z = 3.5 + r * Sin(a)
    y = Lerp(PERY + 0.35, 2.5 + 0.4 * Sin(a * 2 + 1), Min(ph, w))
    If u < 0.09 Then
        x = Lerp(PERX, x, Ease(u / 0.09))
        z = Lerp(PERZ, z, Ease(u / 0.09))
    End If
    If u > 0.93 Then
        x = Lerp(x, PERX, Ease((u - 0.93) / 0.07))
        z = Lerp(z, PERZ, Ease((u - 0.93) / 0.07))
    End If
End Sub

' UpdateParrot animates one frame: the idle sway and head tilt, the hop with its flap, the open beak or the flight.
Public Sub UpdateParrot(t As Double, dt As Double)
    Dim x, y, z, nx, ny, nz, u, fl, hop, bank, k, dy As Double
    If homing Then
        homeT += dt
        k = Ease(homeT / 0.7)
        If homeT >= 0.7 Then
            ResetParrot
        Else
            PositionEntity parrot, Lerp(homeX, PERX, k), Lerp(homeY, PERY, k) + 0.25 * Sin(PI * k), Lerp(homeZ, PERZ, k)
            LookAt parrot, 2 * EntityX(parrot, True) - PERX, 2 * EntityY(parrot, True) - PERY - 0.25, 2 * EntityZ(parrot, True) - PERZ
            RotateEntity pBank, 6 * Sin(t * 9), 0, 0
            fl = 55 + 40 * Sin(t * 20)
            RotateEntity pWL, 0, 0, -fl * (1 - k)
            RotateEntity pWR, 0, 0, fl * (1 - k)
            Exit Sub
        End If
    End If
    If flying Then
        flyT += dt
        u = flyT / FLYTIME
        If u >= 1 Then
            ResetParrot
        Else
            FlyPoint u, x, y, z
            FlyPoint Min(1.0, u + 0.012), nx, ny, nz
            PositionEntity parrot, x, y, z
            If Abs(nx - x) + Abs(nz - z) > 0.0001 Then LookAt parrot, 2 * x - nx, 2 * y - ny, 2 * z - nz
            If u > 0.95 Then
                k = Ease((u - 0.95) / 0.05)
                dy = -32 - EntityYaw(parrot)
                If dy > 180 Then dy -= 360
                If dy < -180 Then dy += 360
                RotateEntity parrot, EntityPitch(parrot) * (1 - k), EntityYaw(parrot) + dy * k, 0
            End If
            bank = 22 * Sin((u * 2 * PI) * 1.0) + 0
            RotateEntity pBank, 8 * Sin(t * 9), 0, -bank
            fl = 55 + 40 * Sin(t * 20)
            RotateEntity pWL, 0, 0, -fl
            RotateEntity pWR, 0, 0, fl
            RotateEntity pTail, -4 + 6 * Sin(t * 5), 0, 0
            RotateEntity pHead, 0, 0, 0
            RotateEntity pBeak, 14 * beakV, 0, 0
            Exit Sub
        End If
    End If
    hopT += dt
    listenV = Approach(listenV, listenT, 4, dt)
    hop = 0
    fl = 0
    If hopT < 0.5 Then
        hop = 0.3 * Sin(PI * Min(1.0, hopT / 0.5))
        fl = 24 * Sin(hopT * 34) * (1 - hopT / 0.5)
    End If
    PositionEntity parrot, PERX, PERY + hop, PERZ
    RotateEntity parrot, 0, -32 + 5 * Sin(t * 0.9), 0
    RotateEntity pBank, 3 * Sin(t * 1.3), 0, 2.5 * Sin(t * 1.1)
    RotateEntity pHead, -4 + 5 * Sin(t * 1.7) * 0.4, -26 * listenV + 5 * Sin(t * 0.6), 17 * listenV + 3 * Sin(t * 1.3)
    RotateEntity pBeak, 32 * beakV, 0, 0
    RotateEntity pWL, 0, 0, -(7 + fl + 40 * Max(0.0, hop / 0.3))
    RotateEntity pWR, 0, 0, 7 + fl + 40 * Max(0.0, hop / 0.3)
    RotateEntity pTail, -28 + 3 * Sin(t * 1.3), 0, 0
End Sub
