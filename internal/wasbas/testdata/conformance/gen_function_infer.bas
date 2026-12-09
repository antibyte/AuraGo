' gen_function_infer: generic functions and subs with inferred and explicit type arguments and T() parameters
Function Larger(Of T)(a As T, b As T) As T
    If a > b Then Return a
    Return b
End Function
Sub Exchange(Of T)(ByRef a As T, ByRef b As T)
    Dim tmp As T = a
    a = b
    b = tmp
End Sub
Function FirstOf(Of T)(xs() As T) As T
    Return xs(LBound(xs))
End Function
Function CountIf(Of T)(xs() As T, probe As T) As Integer
    Dim n As Integer
    For Each x As T In xs
        If x = probe Then n += 1
    Next
    Return n
End Function
Print Larger(3, 9) & " " & Larger("pear", "apple") & " " & Larger(2.5, 1)
Print Larger(Of Double)(3, 5) / 2 & " " & Larger(Of Long)(7, 2147483647) + 1
Dim p As Integer = 1, q As Integer = 2
Exchange p, q
Print p & " " & q
Dim s1 As String = "left", s2 As String = "right"
Exchange s1, s2
Print s1 & " " & s2
Dim words() As String = {"x", "y", "x", "z", "x"}
Dim nums() As Integer = {4, 8, 4}
Print FirstOf(words) & " " & FirstOf(nums) & " " & CountIf(words, "x") & " " & CountIf(nums, 4)
Print "doubles " & CountIf(Of Double)({0.5, 1.5, 0.5}, 0.5)
