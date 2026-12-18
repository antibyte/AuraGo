' thread_values: every kind of value survives the copy into a thread and back (arguments, results and the global snapshot)
Enum Color
    Red
    Green = 7
    Blue
End Enum
Type Pt
    X As Integer
    Y As Integer
End Type
Type Seg
    A As Pt
    B As Pt
    Name As String
End Type
Class Animal
    Public Name As String
    Public Legs As Integer
    Overridable Function Say() As String
        Return Name & " makes a sound"
    End Function
End Class
Class Dog
    Inherits Animal
    Public Tricks As Integer
    Overrides Function Say() As String
        Return Name & " barks " & Tricks
    End Function
End Class
Class Kennel
    Public Owner As Animal
    Public Pet As Animal
End Class
Class Pair
    Public First As Animal
    Public Second As Animal
End Class
Class Ring
    Public Id As Integer
    Public Other As Ring
End Class

Dim gInt As Integer = 42
Dim gStr As String = "snap"
Dim gLong As Long = 5000000000
Dim gColor As Color = Color.Green
Dim gPt As Pt
Dim gArr(1 To 3) As Integer
Dim gObj As New Dog()

Function JI(a() As Integer) As String
    Dim s As String = LBound(a) & ".." & UBound(a) & ":"
    Dim i As Integer
    For i = LBound(a) To UBound(a)
        s &= " " & a(i)
    Next
    Return s
End Function

Function Scalars(b As Boolean, y As Byte, s As Short, i As Integer, l As Long, f As Single, d As Double, c As Color) As String
    Return b & " " & y & " " & s & " " & i & " " & l & " " & f & " " & d & " " & c
End Function
Function EchoD(d As Double) As Double
    Return d
End Function
Function EchoS(f As Single) As Single
    Return f
End Function
Function Strs(a As String, b As String) As String
    Return "[" & a & "][" & b & "] " & Len(a) & " " & Len(b)
End Function
Function EchoStr(s As String) As String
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
Function RevBytes(a() As Byte) As Byte()
    Dim res() As Byte
    Dim i As Integer
    ReDim res(LBound(a) To UBound(a))
    For i = LBound(a) To UBound(a)
        res(i) = a(UBound(a) - (i - LBound(a)))
    Next
    Return res
End Function
Function RevShorts(a() As Short) As Short()
    Dim res() As Short
    Dim i As Integer
    ReDim res(LBound(a) To UBound(a))
    For i = LBound(a) To UBound(a)
        res(i) = a(UBound(a) - (i - LBound(a)))
    Next
    Return res
End Function
Function RevStrings(a() As String) As String()
    Dim res() As String
    Dim i As Integer
    ReDim res(LBound(a) To UBound(a))
    For i = LBound(a) To UBound(a)
        res(i) = a(UBound(a) - (i - LBound(a)))
    Next
    Return res
End Function
Function SwapPts(a() As Pt) As Pt()
    Dim res() As Pt
    Dim i As Integer
    ReDim res(LBound(a) To UBound(a))
    For i = LBound(a) To UBound(a)
        res(i).X = a(i).Y
        res(i).Y = a(i).X
    Next
    Return res
End Function
Function Animals(a() As Animal) As Animal()
    Return a
End Function
Function DynInfo(a() As Integer) As String
    Return "dyn " & LBound(a) & " " & UBound(a)
End Function
Function DynBack(a() As Integer) As Integer()
    Return a
End Function
Function Flip(s As Seg) As Seg
    Dim r As Seg
    r.A = s.B
    r.B = s.A
    r.Name = s.Name & "!"
    Return r
End Function
Function EchoAnimal(a As Animal) As Animal
    Return a
End Function
Function IsNone(a As Animal) As Boolean
    Return a Is Nothing
End Function
Function Speak(k As Kennel) As String
    Return k.Owner.Say() & " / " & k.Pet.Say()
End Function
Function Visit(k As Kennel) As Kennel
    k.Pet.Name = k.Pet.Name & "!"
    Return k
End Function
Function SameInside(p As Pair) As Boolean
    Return p.First Is p.Second
End Function
Function Back(p As Pair) As Pair
    Return p
End Function
Function Spin(r As Ring) As Ring
    r.Other.Id += 100
    Return r
End Function
Function Doubled(l As List(Of Integer)) As List(Of Integer)
    Dim res As New List(Of Integer)
    For Each v As Integer In l
        res.Add(v * 2)
    Next
    Return res
End Function
Function Bump(m As Map(Of String, Integer)) As Map(Of String, Integer)
    m("a") = m("a") + 1
    m("new") = 9
    Return m
End Function
Function Zoo(l As List(Of Animal)) As List(Of Animal)
    l(0).Name = "first"
    Return l
End Function
Function Make(n As String) As Animal
    Dim d As New Dog()
    d.Name = n
    d.Legs = 4
    d.Tricks = 2
    Return d
End Function
Function ReadAll() As String
    Return gInt & " " & gStr & " " & gLong & " " & gColor & " " & gPt.X & "," & gPt.Y & " " & JI(gArr) & " " & gObj.Say() & " " & gObj.Legs
End Function

' scalars, smallest and largest values
Dim t1 = Thread Scalars(True, 0, -32768, -2147483648, -9223372036854775807 - 1, 0.1, -1234.5678, Color.Red)
Dim t2 = Thread Scalars(False, 255, 32767, 2147483647, 9223372036854775807, -16777216, 0.5, Color.Blue)
Print t1.Result
Print t2.Result
Dim td = Thread EchoD(1.7976931348623157E+308)
Dim ts = Thread EchoS(3.4028235E+38)
Print "extremes " & (td.Result = 1.7976931348623157E+308) & " " & (ts.Result = CSng(3.4028235E+38))
' strings
Dim euro As String = Chr(8364)
Dim emoji As String = Chr(55357) & Chr(56832)
Dim text As String = "a" & euro & "b" & emoji & "z"
Dim t3 = Thread Strs("", text)
Print t3.Result
Dim t4 = Thread EchoStr(text)
Print "text " & (t4.Result = text) & " " & Len(t4.Result) & " " & Asc(Mid(t4.Result, 4, 1)) & " " & Asc(Mid(t4.Result, 5, 1))
Dim t5 = Thread EchoStr("")
Print "empty " & Len(t5.Result)
' arrays
Dim a1(-2 To 2) As Integer
Dim i As Integer
For i = -2 To 2
    a1(i) = i * 10
Next
Dim t6 = Thread Twice(a1)
Print JI(t6.Result)
Print JI(a1)
Dim m2(1 To 2, 0 To 2) As Integer
Dim j As Integer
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
by(1) = 0
by(2) = 200
by(3) = 255
Dim t8 = Thread RevBytes(by)
Dim rb() As Byte = t8.Result
Print "bytes " & LBound(rb) & ".." & UBound(rb) & " " & rb(1) & " " & rb(2) & " " & rb(3)
Dim sh(0 To 2) As Short
sh(0) = -32768
sh(1) = 5
sh(2) = 32767
Dim t9 = Thread RevShorts(sh)
Dim rs() As Short = t9.Result
Print "shorts " & rs(0) & " " & rs(1) & " " & rs(2)
Dim st(0 To 2) As String
st(0) = ""
st(1) = "x" & euro
st(2) = emoji
Dim t10 = Thread RevStrings(st)
Dim rt() As String = t10.Result
Print "strings [" & rt(0) & "][" & rt(1) & "][" & rt(2) & "] " & Len(rt(0)) & Len(rt(1)) & Len(rt(2))
Dim pts(2) As Pt
For i = 0 To 2
    pts(i).X = i
    pts(i).Y = i * 7
Next
Dim t11 = Thread SwapPts(pts)
Dim rp() As Pt = t11.Result
Print "records " & rp(0).X & "," & rp(0).Y & " " & rp(1).X & "," & rp(1).Y & " " & rp(2).X & "," & rp(2).Y
Dim d1 As New Dog()
d1.Name = "Rex"
d1.Legs = 4
d1.Tricks = 3
Dim zs(2) As Animal
zs(0) = d1
zs(1) = d1
Dim t12 = Thread Animals(zs)
Dim ra() As Animal = t12.Result
Print "objects " & ra(0).Say() & " " & (ra(0) Is ra(1)) & " " & (ra(2) Is Nothing) & " " & (ra(0) Is d1)
Dim e() As Integer
Dim t13 = Thread DynInfo(e)
Print t13.Result
Dim t14 = Thread DynBack(e)
Print "back " & LBound(t14.Result) & " " & UBound(t14.Result)
' records
Dim sg As Seg
sg.A.X = 1
sg.A.Y = 2
sg.B.X = 3
sg.B.Y = 4
sg.Name = "seg" & euro
Dim t15 = Thread Flip(sg)
Dim fs As Seg = t15.Result
Print "seg " & fs.A.X & fs.A.Y & fs.B.X & fs.B.Y & " " & fs.Name & " orig " & sg.A.X & sg.A.Y & sg.Name
' Nothing and subclasses
Dim none As Animal
Dim t16 = Thread EchoAnimal(none)
Dim t17 = Thread IsNone(none)
Dim t18 = Thread IsNone(d1)
Print "nothing " & (t16.Result Is Nothing) & " " & t17.Result & " " & t18.Result
Dim kn As New Kennel()
kn.Owner = New Animal()
kn.Owner.Name = "Ann"
kn.Pet = d1
Dim t19 = Thread Speak(kn)
Print t19.Result
Dim t20 = Thread Visit(kn)
Dim kr As Kennel = t20.Result
Print kr.Owner.Say() & " / " & kr.Pet.Say() & " legs " & kr.Pet.Legs & " orig " & kn.Pet.Name
' sharing and cycles
Dim pr As New Pair()
pr.First = d1
pr.Second = d1
Dim t21 = Thread SameInside(pr)
Dim t22 = Thread Back(pr)
Dim pb As Pair = t22.Result
Print "shared " & t21.Result & " " & (pb.First Is pb.Second) & " " & (pb.First Is d1)
Dim pr2 As New Pair()
pr2.First = d1
pr2.Second = New Dog()
pr2.Second.Name = d1.Name
Dim t23 = Thread SameInside(pr2)
Print "separate " & t23.Result
Dim ra1 As New Ring()
Dim ra2 As New Ring()
ra1.Id = 1
ra2.Id = 2
ra1.Other = ra2
ra2.Other = ra1
Dim t24 = Thread Spin(ra1)
Dim rr As Ring = t24.Result
Print "cycle " & rr.Id & " " & rr.Other.Id & " " & (rr.Other.Other Is rr) & " orig " & ra2.Id
' collections
Dim li As New List(Of Integer)
li.Add(3)
li.Add(-4)
li.Add(5)
Dim t25 = Thread Doubled(li)
Dim lr As List(Of Integer) = t25.Result
Print "list " & lr.Count & " " & lr(0) & " " & lr(1) & " " & lr(2) & " orig " & li(0)
Dim mp As New Map(Of String, Integer)
mp("a") = 1
mp("b") = 2
Dim t26 = Thread Bump(mp)
Dim mr As Map(Of String, Integer) = t26.Result
Print "map " & mr.Count & " " & mr("a") & " " & mr("b") & " " & mr("new") & " " & mr.ContainsKey("zzz") & " orig " & mp("a") & " " & mp.Count
Dim la As New List(Of Animal)
la.Add(d1)
la.Add(d1)
Dim t27 = Thread Zoo(la)
Dim lz As List(Of Animal) = t27.Result
Print "zoo " & lz(0).Say() & " " & (lz(0) Is lz(1)) & " orig " & d1.Name
' class result
Dim t28 = Thread Make("Fido")
Dim mk As Animal = t28.Result
Print "made " & mk.Say() & " " & mk.Legs
' snapshot of globals
gObj.Name = "Globe"
gObj.Tricks = 1
gObj.Legs = 3
gPt.X = 8
gPt.Y = 9
For i = 1 To 3
    gArr(i) = i * i
Next
Dim t29 = Thread ReadAll()
gInt = 0
gStr = "changed"
gObj.Name = "Late"
gArr(1) = 99
Print t29.Result
Print "main " & gInt & " " & gStr & " " & gObj.Name & " " & gArr(1)
