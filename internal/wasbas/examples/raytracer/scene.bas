' scene.bas - spheres, moving light, animation and the orbit camera
Import Trig

Public Const SC_LAST = 4
Public Dim spx(SC_LAST) As Double, spy(SC_LAST) As Double, spz(SC_LAST) As Double
Public Dim spr(SC_LAST) As Double, spr2(SC_LAST) As Double, spri(SC_LAST) As Double
Public Dim spcr(SC_LAST) As Double, spcg(SC_LAST) As Double, spcb(SC_LAST) As Double
Public Dim sprefl(SC_LAST) As Double, spspec(SC_LAST) As Double
Public Dim spshn(SC_LAST) As Integer
Public Dim lgx As Double, lgy As Double, lgz As Double

Public Dim camA As Double = 0.5
Public Dim camD As Double = 8.5
Public Dim cpx As Double, cpy As Double, cpz As Double
Public Dim cfx As Double, cfy As Double, cfz As Double
Public Dim crx As Double, crz As Double
Public Dim cux As Double, cuy As Double, cuz As Double

Const SC_CZ = 6
Const SC_TY = 0.9

Sub ScSet(k As Integer, r As Double, cr As Double, cg As Double, cb As Double, refl As Double, spec As Double, shn As Integer)
    spr(k) = r: spr2(k) = r * r: spri(k) = 1 / r
    spcr(k) = cr: spcg(k) = cg: spcb(k) = cb
    sprefl(k) = refl: spspec(k) = spec: spshn(k) = shn
End Sub

' SceneInit sets the fixed material data of the five spheres.
Public Sub SceneInit()
    ScSet 0, 1.0, 0.82, 0.9, 1.0, 0.84, 1.3, 6
    ScSet 1, 0.5, 0.9, 0.08, 0.06, 0.16, 1.0, 5
    ScSet 2, 0.4, 0.95, 0.62, 0.08, 0.2, 1.0, 5
    ScSet 3, 0.45, 0.1, 0.7, 0.2, 0.14, 0.9, 4
    ScSet 4, 0.6, 0.12, 0.3, 0.95, 0.18, 1.1, 6
End Sub

' SceneUpdate places the spheres and the light for animation time t (seconds).
Public Sub SceneUpdate(t As Double)
    Dim a As Double
    spx(0) = 0: spy(0) = 1.15 + 0.12 * SinR(t * 1.3): spz(0) = SC_CZ
    a = t * 0.7
    spx(1) = 2.6 * CosR(a): spz(1) = SC_CZ + 2.6 * SinR(a): spy(1) = 0.6 + 0.12 * SinR(t * 2.1)
    spx(2) = -spx(1): spz(2) = SC_CZ - 2.6 * SinR(a): spy(2) = 0.45 + 0.1 * SinR(t * 2.1 + 3)
    a = -t * 0.45 + 1.2
    spx(3) = 3.7 * CosR(a): spz(3) = SC_CZ + 3.7 * SinR(a): spy(3) = 0.5 + 0.2 * (1 + SinR(t * 1.7))
    a = t * 0.3 + 3.9
    spx(4) = 4.9 * CosR(a): spz(4) = SC_CZ + 4.9 * SinR(a): spy(4) = 0.6 + 0.15 * SinR(t * 1.1 + 1)
    a = t * 0.9
    lgx = 4.2 * CosR(a): lgz = SC_CZ + 4.2 * SinR(a): lgy = 4.4 + 0.8 * SinR(t * 0.6)
End Sub

' CameraUpdate computes position and basis (forward f, right r, up u) of the orbit camera.
Public Sub CameraUpdate()
    Dim l, rl As Double
    cpx = camD * SinR(camA)
    cpy = 1.5 + camD * 0.18
    cpz = SC_CZ - camD * CosR(camA)
    cfx = -cpx: cfy = SC_TY - cpy: cfz = SC_CZ - cpz
    l = 1 / Sqr(cfx * cfx + cfy * cfy + cfz * cfz)
    cfx = cfx * l: cfy = cfy * l: cfz = cfz * l
    rl = 1 / Sqr(cfx * cfx + cfz * cfz)
    crx = cfz * rl: crz = -cfx * rl
    cux = cfy * crz: cuy = cfz * crx - cfx * crz: cuz = -cfy * crx
End Sub
