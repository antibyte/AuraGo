' fn_array_results: functions return arrays through Return or their name; a result never set is empty
Function Evens(n As Integer) As Integer()
    Dim r(n - 1) As Integer
    Dim i As Integer
    For i = 0 To n - 1
        r(i) = i * 2
    Next
    Return r
End Function
Function Hues() As String()
    Hues = {"red", "green", "blue"}
End Function
Function NoneYet() As Double()
    Print "none yet"
End Function
Function Scaled(xs() As Integer, k As Integer) As Integer()
    Dim res() As Integer
    ReDim res(UBound(xs))
    Dim i As Integer
    For i = 0 To UBound(xs)
        res(i) = xs(i) * k
    Next
    Return res
End Function
Function Listing(xs() As Integer) As String
    Dim s As String
    Dim i As Integer
    For i = 0 To UBound(xs)
        s = s & " " & xs(i)
    Next
    Return "[" & s & " ]"
End Function
Dim ev() As Integer = Evens(4)
Print Listing(ev)
Print Listing(Scaled(ev, 10))
Print Listing(Scaled(Evens(2), 3))
Dim cs = Hues()
Print cs(0) & "/" & cs(2) & " " & UBound(cs)
Print "empty " & UBound(NoneYet())
Dim same() As Integer = ev
same(0) = 99
Print "shared " & ev(0)
ev = Evens(1)
Print Listing(ev) & " " & Listing(same)
For Each h In Hues()
    Print "<" & h & ">";
Next
Print
