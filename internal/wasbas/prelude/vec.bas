' vec.bas: 2D and 3D vectors of the prelude (Part 0 section 7.2)
Public Type Vec2
    X As Double
    Y As Double
    Sub New(x As Double, y As Double)
        Me.X = x
        Me.Y = y
    End Sub
    Function Length() As Double
        Return Sqr(X * X + Y * Y)
    End Function
    Function Normalized() As Vec2
        Dim n As Double = Length()
        If n = 0 Then Return Vec2(0, 0)
        Return Vec2(X / n, Y / n)
    End Function
    Function Dot(o As Vec2) As Double
        Return X * o.X + Y * o.Y
    End Function
    Operator +(a As Vec2, b As Vec2) As Vec2
        Return Vec2(a.X + b.X, a.Y + b.Y)
    End Operator
    Operator -(a As Vec2, b As Vec2) As Vec2
        Return Vec2(a.X - b.X, a.Y - b.Y)
    End Operator
    Operator -(a As Vec2) As Vec2
        Return Vec2(-a.X, -a.Y)
    End Operator
    Operator *(a As Vec2, s As Double) As Vec2
        Return Vec2(a.X * s, a.Y * s)
    End Operator
    Operator *(s As Double, a As Vec2) As Vec2
        Return Vec2(a.X * s, a.Y * s)
    End Operator
    Operator /(a As Vec2, s As Double) As Vec2
        Return Vec2(a.X / s, a.Y / s)
    End Operator
    Operator =(a As Vec2, b As Vec2) As Boolean
        Return a.X = b.X AndAlso a.Y = b.Y
    End Operator
    Operator <>(a As Vec2, b As Vec2) As Boolean
        Return a.X <> b.X OrElse a.Y <> b.Y
    End Operator
End Type

Public Type Vec3
    X As Double
    Y As Double
    Z As Double
    Sub New(x As Double, y As Double, z As Double)
        Me.X = x
        Me.Y = y
        Me.Z = z
    End Sub
    Function Length() As Double
        Return Sqr(X * X + Y * Y + Z * Z)
    End Function
    Function Normalized() As Vec3
        Dim n As Double = Length()
        If n = 0 Then Return Vec3(0, 0, 0)
        Return Vec3(X / n, Y / n, Z / n)
    End Function
    Function Dot(o As Vec3) As Double
        Return X * o.X + Y * o.Y + Z * o.Z
    End Function
    Function Cross(o As Vec3) As Vec3
        Return Vec3(Y * o.Z - Z * o.Y, Z * o.X - X * o.Z, X * o.Y - Y * o.X)
    End Function
    Operator +(a As Vec3, b As Vec3) As Vec3
        Return Vec3(a.X + b.X, a.Y + b.Y, a.Z + b.Z)
    End Operator
    Operator -(a As Vec3, b As Vec3) As Vec3
        Return Vec3(a.X - b.X, a.Y - b.Y, a.Z - b.Z)
    End Operator
    Operator -(a As Vec3) As Vec3
        Return Vec3(-a.X, -a.Y, -a.Z)
    End Operator
    Operator *(a As Vec3, s As Double) As Vec3
        Return Vec3(a.X * s, a.Y * s, a.Z * s)
    End Operator
    Operator *(s As Double, a As Vec3) As Vec3
        Return Vec3(a.X * s, a.Y * s, a.Z * s)
    End Operator
    Operator /(a As Vec3, s As Double) As Vec3
        Return Vec3(a.X / s, a.Y / s, a.Z / s)
    End Operator
    Operator =(a As Vec3, b As Vec3) As Boolean
        Return a.X = b.X AndAlso a.Y = b.Y AndAlso a.Z = b.Z
    End Operator
    Operator <>(a As Vec3, b As Vec3) As Boolean
        Return a.X <> b.X OrElse a.Y <> b.Y OrElse a.Z <> b.Z
    End Operator
End Type
