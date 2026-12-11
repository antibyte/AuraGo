' opt_strbuild_slice: s = s + Mid$(w, k, 2) + "." in a loop copies the slice straight into the builder; a start of 0 raises 5 at its line
' expect-error: 5 @ 7
Function Pick(w As String, n As Integer, first As Integer) As String
    Dim s As String = "["
    Dim i As Integer
    For i = 1 To n
        s = s + Mid$(w, first + i, 2) + "."
    Next
    Return s + "]"
End Function

Print Pick("abcdefgh", 3, 0)
Print Pick("abcdefgh", 5, 4)
Print Pick("abcdefgh", 2, -1)
