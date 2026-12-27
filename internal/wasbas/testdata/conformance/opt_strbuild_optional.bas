' opt_strbuild_optional: optional suffixes, invariant chunks, empty loop and invalid Chr$ after a yield
' expect-error: 5 @ 8
Function Row(sep As String, n As Integer, first As Integer) As String
    Dim s As String = "["
    Dim i As Integer
    For i = 1 To n
        Sleep 0
        s = s + Chr$(first + i)
        If i < n Then s = s + sep
    Next
    Return s + "]"
End Function
Function FilterText(part As String, n As Integer) As String
    Dim s As String = ""
    Dim i As Integer
    For i = 1 To n
        If i Mod 2 = 0 Then s = s + part
    Next
    Return s
End Function
Print Row("..", 0, -2)
Print Row(",", 4, 64)
Print FilterText("xy", 7)
Print Row("!", 3, 65534)
