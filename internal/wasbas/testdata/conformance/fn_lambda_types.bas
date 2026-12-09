' fn_lambda_types: lambdas over every value kind, several lambdas per signature, function values in fields and arrays
Type Pt
    X As Integer
    Y As Integer
End Type
Class Shape
    Public Area As Function() As Double
End Class
Function Total(xs() As Integer, pick As Function(Integer) As Boolean) As Integer
    Dim i As Integer
    Dim s As Integer
    For i = 0 To UBound(xs)
        If pick(xs(i)) Then s += xs(i)
    Next
    Return s
End Function
Dim ops() As Function(Integer, Integer) As Integer = {Function(a, b) a + b, Function(a, b) a - b, Function(a, b) a * b}
For Each op As Function(Integer, Integer) As Integer In ops
    Print "op " & op(7, 3)
Next
Dim nums() As Integer = {1, 2, 5, 6, 9}
Dim evens As Function(Integer) As Boolean = Function(v) v Mod 2 = 0
Dim big As Function(Integer) As Boolean = Function(v) v > 4
Print "evens " & Total(nums, evens) & " big " & Total(nums, big) & " all " & Total(nums, Function(v) True)
Dim moved As Function(Pt, Integer) As Pt = Function(p As Pt, d As Integer) As Pt
    Dim r As Pt = p
    r.X = r.X + d
    Return r
End Function
Dim origin As Pt
origin.Y = 2
Dim q As Pt = moved(origin, 5)
Print "pt " & q.X & "," & q.Y & " origin " & origin.X
Dim sq As New Shape
Dim side As Double = 1.5
sq.Area = Function() side * side
Print "area " & sq.Area()
side = 2
Dim grow As Function(Shape) As Shape = Function(old As Shape) As Shape
    Dim nu As New Shape
    nu.Area = Function() old.Area() * 4
    Return nu
End Function
Dim grown As Shape = grow(sq)
Print "area " & sq.Area() & " grown " & grown.Area()
Dim joiner As Function(String, String) As String = Function(a, b) a & "-" & b
Dim widen As Function(Long) As Long = Function(v) v * 1000000
Dim negate As Function(Boolean) As Boolean = Function(v) Not v
Print joiner("x", "y") & " " & widen(5000) & " " & negate(True)
