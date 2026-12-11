' opt_sra_local: local TYPE values (in a loop with Sleep, a ByVal copy, a swap, a nested TYPE) keep their fields
Type Pair
    a As Integer
    b As Integer
    w As Double
    tag As String
End Type
Type Box
    inner As Pair
    n As Integer
End Type
Function Doubled(p As Pair) As Integer
    p.a *= 2
    Return p.a + p.b
End Function
Function Accumulate(n As Integer) As Integer
    Dim acc As Pair
    Dim i As Integer
    acc.tag = "r"
    For i = 1 To n
        Dim pt As Pair
        pt.a = i
        pt.b = i * i
        acc.a += Doubled(pt)
        If pt.a Mod 2 = 0 Then
            acc.tag &= "e"
        Else
            acc.b += pt.a
            acc.w += 0.75
        End If
        Sleep 0
    Next
    Print acc.tag; acc.b; acc.w
    Return acc.a
End Function
Sub SwapDemo(x As Integer, y As Integer)
    Dim p As Pair, q As Pair, t As Pair
    p.a = x: p.tag = "p"
    q.a = y: q.tag = "q"
    t = p
    p = q
    q = t
    t.a = 0
    Print p.tag; p.a; " "; q.tag; q.a; " "; t.tag; t.a
End Sub
Sub Nest()
    Dim bx As Box
    bx.inner.a = 7
    bx.n = bx.inner.a + 1
    Print bx.n; bx.inner.a
End Sub
Dim r As Integer = Accumulate(4)
Print r
SwapDemo 3, 8
Nest
