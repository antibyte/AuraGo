' arith.bas - signed 16.16 operations. Angles count clockwise turns.
Import Values
Import Hardware
Public Const TAU = 6.283185307179586

Function RawBits(a As Double) As Integer
    Return CInt(a*65536.0)
End Function

Public Function PrefixOp(op As String,a As Double) As Double
    If op = "not" Or op = "!" Then Return BoolVal(Not Truth(a))
    If op = "#" Then
        If TableId(a)>0 Then Return CountItems(TableId(a))
        Return Len(AsText(a))
    End If
    If a >= VNIL Then
        Fault "Expected a number"
        Return VNIL
    End If
    Select Case op
        Case "-"
            Return Fixed(-a)
        Case "~"
            Return (-1 Xor RawBits(a))/65536.0
        Case "@"
            Return ReadMem(CInt(Int(a)),1)
        Case "%"
            Return ReadMem(CInt(Int(a)),2)
        Case "$"
            Return ReadMem(CInt(Int(a)),4)
    End Select
    Return VNIL
End Function

Public Function InfixOp(op As String,a As Double,b As Double) As Double
    Select Case op
        Case "=="
            Return BoolVal(a=b)
        Case "~=","!="
            Return BoolVal(a<>b)
        Case ".."
            Return TextVal(AsText(a) & AsText(b))
    End Select
    If a >= VSTR And a < VTAB And b >= VSTR And b < VTAB Then
        Select Case op
            Case "<"
                Return BoolVal(AsText(a)<AsText(b))
            Case ">"
                Return BoolVal(AsText(a)>AsText(b))
            Case "<="
                Return BoolVal(AsText(a)<=AsText(b))
            Case ">="
                Return BoolVal(AsText(a)>=AsText(b))
        End Select
    End If
    If a >= VNIL Or b >= VNIL Then
        Fault "Non-number in " & op
        Return VNIL
    End If
    Select Case op
        Case "<"
            Return BoolVal(a<b)
        Case "<="
            Return BoolVal(a<=b)
        Case ">"
            Return BoolVal(a>b)
        Case ">="
            Return BoolVal(a>=b)
        Case "+"
            Return Fixed(a+b)
        Case "-"
            Return Fixed(a-b)
        Case "*"
            Return Fixed(a*b)
        Case "/","\"
            If b=0 Then
                If a<0 Then Return -32768
                Return 32767.99998474121
            End If
            If op = "\" Then Return Fixed(Int(a/b))
            Return Fixed(Fix(a/b*65536.0)/65536.0)
        Case "%"
            If b=0 Then Return 0
            Return Fixed(a-Int(a/b)*b)
        Case "^"
            If a=0 And b<0 Then Return 0
            If a<0 And b<>Int(b) Then Return 0
            If a<>0 AndAlso Log(Abs(a))*b>34 Then Return 0
            Return Fixed(a^b)
        Case "&","band"
            Return (RawBits(a) And RawBits(b))/65536.0
        Case "|","bor"
            Return (RawBits(a) Or RawBits(b))/65536.0
        Case "^^","bxor"
            Return (RawBits(a) Xor RawBits(b))/65536.0
        Case "<<","shl"
            Return (RawBits(a) << (CInt(Int(b)) And 31))/65536.0
        Case ">>","shr"
            Return (RawBits(a) >> (CInt(Int(b)) And 31))/65536.0
        Case ">>>","lshr"
            Dim bits As Double = RawBits(a)
            If bits < 0 Then bits += 4294967296.0
            Return Fixed(Int(bits/(2.0^(CInt(Int(b)) And 31)))/65536.0)
        Case "rotl","rotr"
            Dim amount As Integer = CInt(Int(b)) And 31
            If op="rotr" Then amount = 32-amount
            Return InfixOp("|",InfixOp("<<",a,amount),InfixOp(">>>",a,32-amount))
    End Select
    Fault "Invalid operator " & op
    Return VNIL
End Function

Public Function MathCall(s As String) As Double
    Dim a As Double = Num(0), b As Double = Num(1), ang As Double
    Dim t As Integer
    Select Case s
        Case "flr","floor"
            Return Int(a)
        Case "ceil"
            Return Fixed(-Int(-a))
        Case "abs"
            Return Fixed(Abs(a))
        Case "sgn"
            If a < 0 Then Return -1
            Return 1
        Case "min"
            Return Min(a,b)
        Case "max"
            Return Max(a,b)
        Case "mid"
            Return Max(Min(a,b),Min(Max(a,b),Num(2)))
        Case "sqrt"
            Return Fixed(Sqr(Max(0.0,a)))
        Case "cos"
            Return Fixed(Cos(TAU*a))
        Case "sin"
            Return Fixed(-Sin(TAU*a))
        Case "atan2"
            If a = 0 Then
                If b > 0 Then Return 0.75
                Return 0.25
            End If
            ang = -Atn(b/a)/TAU
            If a<0 Then ang += 0.5
            Return Fixed(ang-Int(ang))
        Case "srand"
            rseed = RawBits(a) Xor 12345
            Return VNIL
        Case "rnd"
            rseed = rseed Xor (rseed << 13)
            rseed = rseed Xor ((rseed >> 17) And 32767)
            rseed = rseed Xor (rseed << 5)
            b = (rseed And 65535)/65536.0
            t = TableId(Arg(0))
            If t > 0 Then Return GetField(t,1+Int(b*CountItems(t)))
            Return Fixed(b*Num(0,1))
        Case "bnot"
            Return PrefixOp("~",a)
    End Select
    Return InfixOp(s,a,b)
End Function
