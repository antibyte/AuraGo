' trig.bas - sine and cosine as polynomials (no host math, identical on every runtime)
Public Const TG_PI = 3.141592653589793
Const TG_TWO_PI = 6.283185307179586
Const TG_HALF_PI = 1.5707963267948966

' SinR returns sin(x) for any x in radians (range reduction + odd Taylor polynomial to x^11).
Public Function SinR(x As Double) As Double
    Dim r, r2 As Double
    r = x - TG_TWO_PI * Int(x / TG_TWO_PI + 0.5)
    If r > TG_HALF_PI Then r = TG_PI - r
    If r < -TG_HALF_PI Then r = -TG_PI - r
    r2 = r * r
    Return r * (1 + r2 * (-1 / 6 + r2 * (1 / 120 + r2 * (-1 / 5040 + r2 * (1 / 362880 + r2 * (-1 / 39916800))))))
End Function

' CosR returns cos(x) for any x in radians.
Public Function CosR(x As Double) As Double
    Return SinR(x + TG_HALF_PI)
End Function
