' zxtape.bas - ROM tape blocks and a directory of playable header/data pairs.
Import ImageIO

Public Dim blockFlag(511) As Integer, blockText(511) As String
Public Dim blockCount As Integer, rowBlock(255) As Integer

Public Sub ClearBlocks()
    Dim j As Integer
    For j = 0 To blockCount-1
        blockText(j) = ""
    Next
    blockCount = 0
    mediaCount = 0
    imageBytes = ""
    mediaRows = ""
End Sub

Public Function WordString(v As Integer) As String
    Return Chr(v And 255) & Chr((v \ 256) And 255)
End Function

Public Function HeaderWord(h As String, offset As Integer) As Integer
    Return Asc(Mid(h,offset+1,1)) + Asc(Mid(h,offset+2,1))*256
End Function

Public Function KeepBlock(flag As Integer, payload As String) As Boolean
    If blockCount >= 512 Then Return RejectImage("Too many tape blocks")
    blockFlag(blockCount) = flag
    blockText(blockCount) = payload
    blockCount += 1
    Return True
End Function

' Disk files with Spectrum metadata enter the same deck as tape files.
Public Function DiskFile(title As String, kind As Integer, arg1 As Integer, arg2 As Integer, content As String) As Boolean
    Dim h As String = Chr(kind) & Left(title & "          ",10) & WordString(Len(content)) & WordString(arg1) & WordString(arg2)
    If Not KeepBlock(0,h) Then Return False
    Return KeepBlock(255,content)
End Function

Public Function MakeDirectory() As Boolean
    Dim j As Integer, kind As Integer, n As Integer
    Dim h As String, labelText As String, title As String
    For j = 0 To blockCount-1
        h = blockText(j)
        If blockFlag(j) = 0 And Len(h) = 17 Then
            If j+1 >= blockCount OrElse blockFlag(j+1) <> 255 Then Return RejectImage("Missing data block")
            n = HeaderWord(h,11)
            If n <> Len(blockText(j+1)) Then Return RejectImage("Header size mismatch")
            kind = Asc(h)
            labelText = ""
            If kind = 0 Then labelText = "BASIC"
            If kind = 3 Then labelText = "CODE"
            If labelText <> "" And n > 0 Then
                title = SafeName(Mid(h,2,10))
                rowBlock(mediaCount) = j
                AppendRow labelText & "   " & title & "   " & Trim(Str(n)) & " B"
            End If
        End If
    Next
    If mediaCount = 0 Then Return RejectImage("No BASIC or CODE headers")
    Return True
End Function

' p points to the flag. The last byte makes the XOR of all bytes zero.
Function ReadPayload(p As Integer, n As Integer) As Boolean
    If n < 2 Or n > 65537 Or p+n > Len(imageBytes) Then Return RejectImage("Invalid tape length")
    Dim j As Integer, check As Integer
    For j = p To p+n-1
        check = check Xor Octet(j)
    Next
    If check <> 0 Then Return RejectImage("Tape checksum error")
    Return KeepBlock(Octet(p), Mid(imageBytes,p+2,n-2))
End Function

Public Function ScanTape(tzx As Boolean) As Boolean
    Dim p As Integer, id As Integer, n As Integer, extent As Integer, records As Integer
    If tzx Then
        If Len(imageBytes) < 10 OrElse Left(imageBytes,8) <> ("ZXTape!" & Chr(26)) OrElse Octet(8) <> 1 Then Return RejectImage("Invalid TZX header")
        p = 10
    End If
    Do While p < Len(imageBytes)
        records += 1
        If records > 8192 Then Return RejectImage("Too many tape records")
        n = -1
        extent = 0
        If Not tzx Then
            If p+2 > Len(imageBytes) Then Return RejectImage("Short TAP header")
            n = Little(p)
            p += 2
        Else
            id = Octet(p)
            p += 1
            Select Case id
                Case 16
                    If p+4 > Len(imageBytes) Then Return RejectImage("Short TZX block")
                    n = Little(p+2)
                    p += 4
                Case 17, 20
                    ' Turbo and pure data only when byte aligned and ROM framed.
                    extent = 18
                    If id = 20 Then extent = 10
                    If p+extent > Len(imageBytes) Then Return RejectImage("Short TZX data")
                    p += extent
                    If Octet(p-6) <> 8 Then Return RejectImage("Partial TZX byte")
                    n = Triple(p-3)
                    extent = 0
                Case 18
                    extent = 4
                Case 19
                    If p >= Len(imageBytes) Then Return RejectImage("Short pulse table")
                    extent = 1 + 2 * Octet(p)
                Case 32
                    extent = 2
                Case 33, 48, 51
                    If p >= Len(imageBytes) Then Return RejectImage("Short TZX metadata")
                    extent = 1 + Octet(p)
                    If id = 51 Then extent = 1 + 3 * Octet(p)
                Case 34
                    extent = 0
                Case 49, 50
                    If p+2 > Len(imageBytes) Then Return RejectImage("Short TZX metadata")
                    extent = 2 + Octet(p+1)
                    If id = 50 Then extent = 2 + Little(p)
                Case 53
                    If p+20 > Len(imageBytes) OrElse Octet(p+19) <> 0 Then Return RejectImage("Bad custom info")
                    extent = 20 + Triple(p+16)
                Case 90
                    extent = 9
                Case Else
                    Return RejectImage("Unsupported TZX block " & Trim(Str(id)))
            End Select
        End If
        If n >= 0 Then
            If Not ReadPayload(p,n) Then Return False
            p += n
        End If
        p += extent
        If p > Len(imageBytes) Then Return RejectImage("Truncated tape")
    Loop
    Return True
End Function
