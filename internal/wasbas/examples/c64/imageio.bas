' imageio.bas - offsets on media are zero based. Each code unit is one byte.
Public Dim imageBytes As String
Public Dim mediaRows As String
Public Dim mediaCount As Integer
Public Dim mediaError As String

Public Function Octet(atByte As Integer) As Integer
    Return Asc(Mid(imageBytes, atByte + 1, 1))
End Function

Public Function Little(atByte As Integer) As Integer
    Return Octet(atByte) + 256 * Octet(atByte + 1)
End Function

Public Function Triple(atByte As Integer) As Integer
    Return Little(atByte) + 65536 * Octet(atByte + 2)
End Function

Public Function MediaName(atByte As Integer, amount As Integer) As String
    Return SafeName(Mid(imageBytes,atByte+1,amount))
End Function

' A name occupies one plain-text ListBox entry, including on malformed media.
Public Function SafeName(rawTitle As String) As String
    Dim j As Integer, b As Integer, s As String
    For j = 1 To Len(rawTitle)
        b = Asc(Mid(rawTitle,j,1))
        If b = 0 Or b = 160 Then Exit For
        If b >= 193 And b <= 218 Then b -= 128
        If b < 32 Or b > 126 Or b = 124 Then b = 46
        s = s & Chr(b)
    Next
    If Trim(s) = "" Then Return "(unnamed)"
    Return Trim(s)
End Function

Public Function RejectImage(reason As String) As Boolean
    mediaError = reason
    Return False
End Function

Public Sub AppendRow(rowText As String)
    If mediaCount > 0 Then mediaRows = mediaRows & "|"
    mediaRows = mediaRows & rowText
    mediaCount += 1
End Sub
