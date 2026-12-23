' c64media.bas - extract a complete PRG before touching the emulated machine.
Import ImageIO
Import Cassette

Public Dim loadAddress As Integer
Public Dim loadBytes As String
Dim entryPos(255) As Integer, entrySize(255) As Integer, entryAddr(255) As Integer
Dim diskTracks As Integer
Dim trackStart(81) As Integer

Public Sub Unmount()
    imageBytes = ""
    loadBytes = ""
    mediaRows = ""
    mediaCount = 0
    diskTracks = 0
End Sub

Function AddProgram(title As String, addr As Integer, offset As Integer, n As Integer) As Boolean
    If mediaCount = 256 Then Return RejectImage("Too many programs")
    If n <= 0 Or n > 65536 - addr Or offset < 0 Or offset > Len(imageBytes) - n Then Return RejectImage("Invalid PRG range")
    entryPos(mediaCount) = offset
    entrySize(mediaCount) = n
    entryAddr(mediaCount) = addr
    AppendRow title
    Return True
End Function

Function ScanT64() As Boolean
    If Len(imageBytes) < 64 Or Left(imageBytes,3) <> "C64" Then Return RejectImage("Invalid T64 header")
    Dim slots As Integer = Little(34), j As Integer, p As Integer
    Dim first As Integer, last As Integer, offset As Integer
    If slots < 1 Or 64 + 32 * slots > Len(imageBytes) Or Little(36) > slots Then Return RejectImage("Invalid T64 directory")
    For j = 0 To slots - 1
        p = 64 + j * 32
        If Octet(p) = 1 And (Octet(p+1) = 0 Or (Octet(p+1) And 7) = 2) Then
            first = Little(p+2)
            last = Little(p+4)
            If last = 0 Then last = 65536
            offset = Triple(p+8)
            If Octet(p+11) <> 0 Or offset < 64 + slots * 32 Then Return RejectImage("Invalid T64 offset")
            If Not AddProgram(MediaName(p+16,16), first, offset, last-first) Then Return False
        End If
    Next
    Return True
End Function

Function SectorPos(track As Integer, sector As Integer) As Integer
    If track < 1 Or track > diskTracks Then Return -1
    Dim p As Integer = trackStart(track) + sector * 256
    If p >= trackStart(track+1) Then Return -1
    Return p
End Function

Function ScanDisk(ext As String) As Boolean
    Dim track As Integer = 18, sector As Integer = 1
    Dim j As Integer, t As Integer, sectors As Integer, p As Integer, f As Integer
    Dim seen(3199) As Boolean
    If ext = ".d81" Then
        diskTracks = 80
        track = 40
        sector = 3
    ElseIf ext = ".d71" Then
        diskTracks = 70
    Else
        Select Case Len(imageBytes)
            Case 174848, 175531
                diskTracks = 35
            Case 196608, 197376
                diskTracks = 40
            Case 205312, 206114
                diskTracks = 42
            Case Else
                Return RejectImage("Invalid D64 size")
        End Select
    End If
    For j = 1 To diskTracks
        t = j
        If diskTracks = 70 And t > 35 Then t -= 35
        sectors = 21
        If t >= 18 Then sectors = 19
        If t >= 25 Then sectors = 18
        If t >= 31 Then sectors = 17
        If diskTracks = 80 Then sectors = 40
        trackStart(j+1) = trackStart(j) + sectors * 256
    Next
    p = trackStart(diskTracks+1)
    If Len(imageBytes) <> p And Len(imageBytes) <> p + p \ 256 Then Return RejectImage("Invalid disk size")
    Do While track <> 0
        p = SectorPos(track,sector)
        If p < 0 OrElse seen(p \ 256) Then Return RejectImage("Broken disk directory")
        seen(p \ 256) = True
        For j = 0 To 7
            f = p + j * 32
            If (Octet(f+2) And 7) = 2 Then
                If mediaCount = 256 Then Return RejectImage("Too many programs")
                entryPos(mediaCount) = SectorPos(Octet(f+3), Octet(f+4))
                AppendRow MediaName(f+5,16)
            End If
        Next
        track = Octet(p)
        sector = Octet(p+1)
    Loop
    Return True
End Function

Function ExtractChain(p As Integer) As Boolean
    Dim seen(3199) As Boolean, n As Integer, t As Integer, s As Integer
    Dim prg As String
    Do
        If p < 0 OrElse seen(p \ 256) Then Return RejectImage("Broken PRG sector chain")
        seen(p \ 256) = True
        t = Octet(p)
        s = Octet(p+1)
        n = 254
        If t = 0 Then n = s - 1
        If n < 0 Or Len(prg) + n > 65538 Then Return RejectImage("Invalid PRG size")
        prg = prg & Mid(imageBytes,p+3,n)
        If t = 0 Then Exit Do
        p = SectorPos(t,s)
    Loop
    If Len(prg) < 3 Then Return RejectImage("Empty PRG")
    loadAddress = Asc(Left(prg,1)) + 256 * Asc(Mid(prg,2,1))
    If Len(prg)-2 > 65536-loadAddress Then Return RejectImage("PRG exceeds RAM")
    loadBytes = Mid(prg,3)
    Return True
End Function

Public Function SelectProgram(idx As Integer) As Boolean
    loadBytes = ""
    If idx < 0 Or idx >= mediaCount Then Return RejectImage("Choose a program")
    If diskTracks > 0 Then Return ExtractChain(entryPos(idx))
    loadAddress = entryAddr(idx)
    loadBytes = Mid(imageBytes, entryPos(idx)+1, entrySize(idx))
    Return True
End Function

Function ScanMedia(fileTitle As String) As Boolean
    Dim ext As String = LCase(Right(fileTitle,4)), j As Integer
    Select Case ext
        Case ".prg"
            If Len(imageBytes) < 3 Then Return RejectImage("Empty PRG")
            Return AddProgram("PRG  /  " & SafeName(Left(fileTitle,22)), Little(0),2,Len(imageBytes)-2)
        Case ".p00"
            If Len(imageBytes) < 29 Or Left(imageBytes,8) <> "C64File" & Chr(0) Then Return RejectImage("Invalid P00 header")
            Return AddProgram(MediaName(8,16),Little(26),28,Len(imageBytes)-28)
        Case ".t64"
            Return ScanT64()
        Case ".tap"
            If Not DecodeTape() Then Return False
            For j = 0 To tapeCount - 1
                If Not AddProgram(tapeTitle(j),tapeAddr(j),tapePos(j),tapeSize(j)) Then Return False
            Next
            Return True
        Case ".d64", ".d71", ".d81"
            Return ScanDisk(ext)
    End Select
    Return RejectImage("Unknown C64 format")
End Function

Public Function MountImage(fileTitle As String, content As String) As Boolean
    Unmount
    imageBytes = content
    If ScanMedia(fileTitle) Then
        If mediaCount > 0 Then Return True
        mediaError = "No PRG files found"
    End If
    Unmount
    Return False
End Function
