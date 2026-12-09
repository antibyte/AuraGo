' P4a members: member access, Me and MyBase, constructors and operators
MustInherit Class Base
    Private secret As Integer
    Protected Shared count As Integer
    Sub New(n As Integer)
        secret = n
    End Sub
    Function Peek() As Integer
        Return secret
    End Function
End Class
Class Derived ' expect: WB2211 @12:7
    Inherits Base
End Class
Class Kid
    Inherits Base
    Sub New()
        MyBase.New(1)
        count += 1
    End Sub
    Sub Bump()
        MyBase.New(2) ' expect: WB2210 @22:9
    End Sub
End Class
Class Plain
    Function Twice() As Integer
        Return MyBase.Peek() ' expect: WB2209 @27:16
    End Function
    Shared Function Make() As Integer
        Return Me.Twice() ' expect: WB2209 @30:16
    End Function
End Class
Type Money
    Cents As Long
    Operator +(a As Money, b As Money) As Money
        Return a
    End Operator
    Operator -(a As Money, b As Money, c As Money) As Money ' expect: WB2213 @38:14
        Return a
    End Operator
    Operator *(a As Integer, b As Integer) As Money ' expect: WB2212 @41:14
        Dim m As Money
        Return m
    End Operator
End Type
Dim k As Kid = New Kid()
Print k.secret ' expect: WB2123 @47:9
Print k.Missing ' expect: WB2122 @48:9
Dim b As Base = New Base(1) ' expect: WB2205 @49:21
Dim p As Plain = New Plain()
Print p.Twice()
