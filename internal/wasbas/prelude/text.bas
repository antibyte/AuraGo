' String operations implemented in WasBas.
Public Function __Split(s As String, separator As String) As String()
    Dim parts() As String
    Dim count As Integer = 0
    Dim pos As Integer = 1
    Dim nextPos As Integer
    If Len(separator) = 0 Then
        ReDim parts(Len(s)-1)
        For pos = 1 To Len(s)
            parts(pos-1) = Mid(s, pos, 1)
        Next
        Return parts
    End If
    Do
        nextPos = InStr(pos, s, separator)
        ReDim Preserve parts(count)
        If nextPos = 0 Then
            parts(count) = Mid(s, pos)
        Else
            parts(count) = Mid(s, pos, nextPos-pos)
        End If
        count += 1
        If nextPos = 0 Then Exit Do
        pos = nextPos + Len(separator)
    Loop
    Return parts
End Function

Public Function __Join(parts() As String, separator As String) As String
    Dim result As String = ""
    Dim i As Integer
    For i = LBound(parts) To UBound(parts)
        If i > LBound(parts) Then result &= separator
        result &= parts(i)
    Next
    Return result
End Function
