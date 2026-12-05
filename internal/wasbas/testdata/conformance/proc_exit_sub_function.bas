' proc_exit_sub_function: Exit Sub and Exit Function leave early; Exit Function keeps the result so far
Sub Count(limit As Integer)
    Dim i As Integer
    For i = 1 To 10
        If i > limit Then Exit Sub
        Print i;
    Next
    Print " (full)";
End Sub
Function FirstDiv(n As Integer) As Integer
    FirstDiv = -1
    Dim d As Integer
    For d = 2 To n - 1
        If n Mod d = 0 Then
            FirstDiv = d
            Exit Function
        End If
    Next
End Function
Count 3
Print
Count 20
Print
Print FirstDiv(91); FirstDiv(13)
