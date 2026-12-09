' fn_paramarray: extra arguments are packed into a new 0-based array; one array of that type passes through
Function Total(ParamArray xs() As Integer) As Integer
    Dim s As Integer
    Dim i As Integer
    For i = 0 To UBound(xs)
        s = s + xs(i)
    Next
    Return s
End Function
Function Glue(sep As String, ParamArray parts() As String) As String
    Dim s As String
    Dim i As Integer
    For i = 0 To UBound(parts)
        If i > 0 Then s = s & sep
        s = s & parts(i)
    Next
    Return s & " [" & LBound(parts) & ".." & UBound(parts) & "]"
End Function
Function Mean(ParamArray xs() As Double) As Double
    Dim s As Double
    Dim i As Integer
    For i = 0 To UBound(xs)
        s = s + xs(i)
    Next
    Return s / (UBound(xs) + 1)
End Function
Sub Bump(ParamArray xs() As Integer)
    Dim i As Integer
    For i = 0 To UBound(xs)
        xs(i) = xs(i) + 1
    Next
End Sub
Print "total " & Total(1, 2, 3) & " " & Total() & " " & Total(5)
Dim nums() As Integer = {10, 20, 30}
Print "pass " & Total(nums)
Print Glue("-", "a", "b", "c")
Print Glue("+")
Print "mean " & Mean(1, 2) & " " & Mean(2, 3.5, 6.5)
Bump nums
Print "bumped " & nums(0) & " " & nums(2)
Dim n As Integer = 7
Bump n
Print "n " & n
