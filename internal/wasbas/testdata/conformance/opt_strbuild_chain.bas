' opt_strbuild_chain: s = s + a + b in a loop with Exit For and Sleep 0 becomes a string builder; s is used after the loop
Function Build(n As Integer, stopAt As Integer) As String
    Dim s As String = "<"
    Dim i As Integer
    For i = 1 To n
        If i = stopAt Then Exit For
        Sleep 0
        s = s + Chr$(64 + i) + "."
    Next
    Return s + ">"
End Function

Print Build(3, 99)
Print Build(20, 12)
Print Len(Build(20, 12))
Print Build(0, 1)
