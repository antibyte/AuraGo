' zxdisks.bas - file-level TR-DOS and +3DOS readers for the 48K machine.
Import ImageIO
Import ZXTape

Function TrFile(p As Integer, pos As Integer, capacity As Integer) As Boolean
    Dim title As String = MediaName(p,8)
    Dim kind As Integer = Octet(p+8), n As Integer, arg1 As Integer, arg2 As Integer
    If pos + capacity > Len(imageBytes) Then Return RejectImage("Truncated TR-DOS file")
    If kind = 66 Then
        kind = 0
        n = Little(p+9)
        arg1 = 32768
        arg2 = Little(p+11)
        If arg2 > n Then Return RejectImage("Invalid variables offset")
        If n+4 <= capacity AndAlso Little(pos+n) = &HAA80 Then arg1 = Little(pos+n+2)
    ElseIf kind = 67 Then
        kind = 3
        arg1 = Little(p+9)
        arg2 = 32768
        n = Little(p+11)
    Else
        Return True
    End If
    If n > capacity Then Return RejectImage("TR-DOS file exceeds sectors")
    Return DiskFile(title,kind,arg1,arg2,Mid(imageBytes,pos+1,n))
End Function

Public Function ScanTRD() As Boolean
    Dim p As Integer, pos As Integer
    If Len(imageBytes) < 4096 Or Len(imageBytes) Mod 4096 <> 0 Or Len(imageBytes) > 176*4096 Then Return RejectImage("Invalid TRD size")
    For p = 0 To 2047 Step 16
        If Octet(p) = 0 Then Exit For
        If Octet(p) <> 1 And (Octet(p+8) = 66 Or Octet(p+8) = 67) Then
            If Octet(p+14) >= 16 Or Octet(p+15) = 0 Then Return RejectImage("Bad TRD sector")
            pos = Octet(p+15)*4096 + Octet(p+14)*256
            If Not TrFile(p,pos,Octet(p+13)*256) Then Return False
        End If
    Next
    Return True
End Function

Public Function ScanSCL() As Boolean
    Dim p As Integer, pos As Integer, count As Integer, n As Integer, total As Integer
    If Len(imageBytes) < 9 Or Left(imageBytes,8) <> "SINCLAIR" Then Return RejectImage("Invalid SCL header")
    count = Octet(8)
    pos = 9+count*14
    If count > 128 Or pos > Len(imageBytes) Then Return RejectImage("Truncated SCL directory")
    For p = 9 To 8+count*14 Step 14
        n = Octet(p+13)*256
        If Not TrFile(p,pos,n) Then Return False
        pos += n
    Next
    If pos = Len(imageBytes) Then Return True
    If pos+4 <> Len(imageBytes) Then Return RejectImage("Invalid SCL size")
    For p = 0 To pos-1
        total += Octet(p)
    Next
    If Triple(pos) <> (total And &HFFFFFF) Or Octet(pos+3) <> total \ 16777216 Then Return RejectImage("SCL checksum error")
    Return True
End Function

' Map sector IDs before reading CP/M blocks. On disk, sectors may be interleaved.
Dim sectorOffset(359) As Integer, usedBlock(174) As Boolean
Function ReadTracks() As Boolean
    If Len(imageBytes) < 256 Then Return RejectImage("Short DSK header")
    Dim extended As Boolean = Left(imageBytes,16) = "EXTENDED CPC DSK"
    If Not extended And Left(imageBytes,21) <> "MV - CPCEMU Disk-File" Then Return RejectImage("Invalid DSK header")
    If Octet(48) <> 40 Or Octet(49) <> 1 Then Return RejectImage("Use a 40-track single-sided +3 DSK")
    Dim t As Integer, j As Integer, p As Integer = 256, n As Integer, f As Integer, id As Integer
    For j = 0 To 359
        sectorOffset(j) = 0
    Next
    For t = 0 To 39
        n = Little(50)
        If extended Then n = Octet(52+t)*256
        If n = 0 And extended And t > 1 Then
            ' Unformatted track. Referencing it from an extent is an error.
        Else
            If n < 4864 Or p+n > Len(imageBytes) Then Return RejectImage("Short DSK track")
            If Mid(imageBytes,p+1,10) <> "Track-Info" Or Octet(p+21) <> 9 Then Return RejectImage("Invalid +3 track")
            For j = 0 To 8
                f = p + 24 + j*8
                id = Octet(f+2) - 1
                If id < 0 Or id > 8 Or Octet(f+3) <> 2 Then Return RejectImage("Expected 9 x 512 sectors")
                If extended And Little(f+6) <> 512 Then Return RejectImage("Invalid extended sector")
                If sectorOffset(t*9+id) <> 0 Then Return RejectImage("Duplicate sector ID")
                sectorOffset(t*9+id) = p+256+j*512
            Next
            p += n
        End If
    Next
    Return True
End Function

Function DskDirectory(idx As Integer) As Integer
    Return sectorOffset(9 + idx \ 16) + (idx Mod 16)*32
End Function

Function PlusFile(first As Integer) As Boolean
    Dim key As String = Mid(imageBytes, first+1,12)
    Dim j As Integer, f As Integer, ext As Integer, found As Integer, records As Integer
    Dim b As Integer, p As Integer, check As Integer, n As Integer, kind As Integer, payload As String
    For ext = 0 To 4
        found = -1
        For j = 0 To 63
            f = DskDirectory(j)
            If Octet(f+12) = ext And Mid(imageBytes,f+1,12) = key Then
                If found >= 0 Then Return RejectImage("Duplicate disk extent")
                found = f
            End If
        Next
        If found < 0 Then Exit For
        records = Octet(found+15)
        If records > 128 Then Return RejectImage("Invalid record count")
        For j = 0 To (records+7) \ 8 - 1
            b = Octet(found+16+j)
            If b < 2 Or b > 174 OrElse usedBlock(b) Then Return RejectImage("Invalid +3 file block")
            usedBlock(b) = True
            For p = 9+b*2 To 10+b*2
                If sectorOffset(p) = 0 Then Return RejectImage("Missing +3 sector")
                payload = payload & Mid(imageBytes,sectorOffset(p)+1,512)
            Next
        Next
        payload = Left(payload,ext*16384+records*128)
        If records < 128 Then Exit For
    Next
    If Left(payload,8) <> "PLUS3DOS" Then Return True
    If Len(payload) < 128 OrElse Asc(Mid(payload,9,1)) <> 26 Then Return RejectImage("Short +3DOS header")
    For j = 1 To 127
        check += Asc(Mid(payload,j,1))
    Next
    If (check And 255) <> Asc(Mid(payload,128,1)) Then Return RejectImage("+3DOS checksum error")
    kind = Asc(Mid(payload,16,1))
    n = HeaderWord(payload,16)
    If n+128 > Len(payload) Then Return RejectImage("Truncated +3DOS file")
    If kind <> 0 And kind <> 3 Then Return True
    Return DiskFile(MediaName(first+1,8),kind,HeaderWord(payload,18),HeaderWord(payload,20),Mid(payload,129,n))
End Function

Public Function ScanDSK() As Boolean
    If Not ReadTracks() Then Return False
    Dim j As Integer, p As Integer
    For j = 0 To 174
        usedBlock(j) = False
    Next
    For j = 0 To 63
        p = DskDirectory(j)
        If Octet(p) < 16 And Octet(p+1) > 32 And Octet(p+12) = 0 And Octet(p+14) = 0 Then
            If Not PlusFile(p) Then Return False
        End If
    Next
    Return True
End Function
