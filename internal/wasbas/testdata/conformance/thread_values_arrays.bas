' thread_values_arrays: arrays keep bounds, rank and element kinds through the copy, a dynamic array that was never dimensioned too
Function JI(a() As Integer) As String
    Dim s As String = LBound(a) & ".." & UBound(a) & ":"
    Dim i As Integer
    For i = LBound(a) To UBound(a)
        s &= " " & a(i)
    Next
    Return s
End Function
Function Twice(a() As Integer) As Integer()
    Dim res() As Integer
    Dim i As Integer
    ReDim res(LBound(a) To UBound(a))
    For i = LBound(a) To UBound(a)
        res(i) = a(i) * 2
    Next
    Return res
End Function
Function Negate(m(,) As Integer) As Integer(,)
    Dim res(,) As Integer
    Dim i As Integer
    Dim j As Integer
    ReDim res(LBound(m, 1) To UBound(m, 1), LBound(m, 2) To UBound(m, 2))
    For i = LBound(m, 1) To UBound(m, 1)
        For j = LBound(m, 2) To UBound(m, 2)
            res(i, j) = -m(i, j)
        Next
    Next
    Return res
End Function
Function EchoB(a() As Byte) As Byte()
    Return a
End Function
Function EchoS(a() As Short) As Short()
    Return a
End Function
Function DynInfo(a() As Integer) As String
    Return "dyn " & LBound(a) & " " & UBound(a)
End Function
Function DynBack(a() As Integer) As Integer()
    Return a
End Function
Dim a1(-2 To 2) As Integer
Dim i As Integer
Dim j As Integer
For i = -2 To 2
    a1(i) = i * 10
Next
Dim t6 = Thread Twice(a1)
Print JI(t6.Result)
Print JI(a1)
Dim m2(1 To 2, 0 To 2) As Integer
For i = 1 To 2
    For j = 0 To 2
        m2(i, j) = i * 10 + j
    Next
Next
Dim t7 = Thread Negate(m2)
Dim n2(,) As Integer
n2 = t7.Result
Print "rank2 " & LBound(n2, 1) & ".." & UBound(n2, 1) & " " & LBound(n2, 2) & ".." & UBound(n2, 2) & " " & n2(1, 0) & " " & n2(1, 2) & " " & n2(2, 1)
Dim by(1 To 3) As Byte
by(2) = 200
by(3) = 255
Dim t8 = Thread EchoB(by)
Dim rb() As Byte = t8.Result
Print "bytes " & LBound(rb) & ".." & UBound(rb) & " " & rb(1) & " " & rb(2) & " " & rb(3)
Dim sh(0 To 2) As Short
sh(0) = -32768
sh(1) = 5
sh(2) = 32767
Dim t9 = Thread EchoS(sh)
Dim rs() As Short = t9.Result
Print "shorts " & rs(0) & " " & rs(1) & " " & rs(2)
Dim e() As Integer
Dim t13 = Thread DynInfo(e)
Print t13.Result
Dim t14 = Thread DynBack(e)
Print "back " & LBound(t14.Result) & " " & UBound(t14.Result)
