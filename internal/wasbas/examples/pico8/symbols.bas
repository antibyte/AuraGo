' symbols.bas - convert UTF-8 text files and the common P8SCII controller keys.
' A binary import holds one byte per WasBas character.
Public Function UtfSource(s As String) As String
    Dim i As Integer = 1, startAt As Integer = 1, n As Integer, u As Integer, b As Integer, j As Integer
    Dim part As String, result As String
    Do While i<=Len(s)
        u = Asc(Mid(s,i,1))
        n = 0
        If u>=194 And u<224 Then n = 1
        If u>=224 And u<240 Then n = 2
        If u>=240 And u<=244 Then n = 3
        If n>0 And i+n<=Len(s) Then
            u = u And (63 >> n)
            For j = 1 To n
                b = Asc(Mid(s,i+j,1))
                If b<128 Or b>=192 Then Exit For
                u = 64*u+(b And 63)
            Next
            If j>n And u<=1114111 And (u<55296 Or u>57343) Then
                part = part & Mid(s,startAt,i-startAt)
                If u>=65536 Then
                    u -= 65536
                    part = part & Chr(55296+(u >> 10)) & Chr(56320+(u And 1023))
                ElseIf u<>65279 Then
                    part = part & Chr(u)
                End If
                i += n
                startAt = i+1
                If Len(part)>240 Then
                    result = result & part
                    part = ""
                End If
            End If
        End If
        i += 1
    Loop
    Return result & part & Mid(s,startAt)
End Function

Public Function PadSymbols(s As String, unpack As Boolean) As String
    Dim i As Integer, icon As String, b As Integer
    If Not unpack Then s = Replace(s,Chr(65039),"")
    For i = 0 To 6
        Select Case i
            Case 0
                icon = Chr(11013)
                b = 139
            Case 1
                icon = Chr(10145)
                b = 145
            Case 2
                icon = Chr(11014)
                b = 148
            Case 3
                icon = Chr(11015)
                b = 131
            Case 4
                icon = Chr(55356) & Chr(56702)
                b = 142
            Case 5
                icon = Chr(10062)
                b = 151
            Case 6
                icon = Chr(9829)
                b = 135
        End Select
        If unpack Then s = Replace(s,Chr(b),icon) Else s = Replace(s,icon,Chr(b))
    Next
    Return s
End Function

Public Function GlyphKey(c As String) As Integer
    Select Case Asc(c)
        Case 139
            Return 0
        Case 145
            Return 1
        Case 148
            Return 2
        Case 131
            Return 3
        Case 142
            Return 4
        Case 151
            Return 5
    End Select
    Return -1
End Function
