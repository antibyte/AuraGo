' fn_overloads: module overloads pick the exact match, else the most specific widening; Subs and ByRef too
Function Describe(n As Integer) As String
    Return "Integer " & n
End Function
Function Describe(x As Double) As String
    Return "Double " & x
End Function
Function Describe(s As String) As String
    Return "String " & s
End Function
Function Describe(a As Integer, b As Integer) As String
    Return "pair -> " & Describe(a + b)
End Function
Sub Widen(v As Long)
    Print "Long " & v
End Sub
Sub Widen(v As Double)
    Print "Double " & v
End Sub
Sub Grow(ByRef n As Integer)
    n = n * 2
End Sub
Sub Grow(ByRef s As String)
    s = s & s
End Sub
Print Describe(3)
Print Describe(2.5)
Print Describe("hi")
Print Describe(1, 2)
Dim big As Long = 7
Print Describe(big)
Dim f As Single = 1.5
Print Describe(f)
Widen 4
Widen big
Widen 0.25
Dim k As Integer = 21
Dim t As String = "ab"
Grow k
Grow t
Print k & " " & t
