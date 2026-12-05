' trig.bas - sine and cosine from a polynomial (no host math, so every build agrees)

Public Const PI = 3.14159265358979
Public Const TWOPI = 6.28318530717958
Public Const HALFPI = 1.5707963267949

' Sine folds the angle (radians) into -PI/2 .. PI/2 and evaluates the Taylor
' series up to x^11, which is accurate to about 1e-7 there.
Public Function Sine(a As Double) As Double
    Dim x, x2 As Double
    x = a - TWOPI * Int(a / TWOPI + 0.5)
    If x > HALFPI Then
        x = PI - x
    ElseIf x < -HALFPI Then
        x = -PI - x
    End If
    x2 = x * x
    Return x * (1 - x2 / 6 * (1 - x2 / 20 * (1 - x2 / 42 * (1 - x2 / 72 * (1 - x2 / 110)))))
End Function

Public Function Cosine(a As Double) As Double
    Return Sine(a + HALFPI)
End Function
