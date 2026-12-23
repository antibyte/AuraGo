' deck.bas - hand standard blocks to the real 48K ROM at LD-BYTES.
Import Memory
Import Z80regs
Import Z80
Import Keys
Import ImageIO
Import ZXTape
Import ZXDisks

Const LD_BYTES = &H0556
Public Dim deckStatus As String
Public Dim booting As Boolean
Dim tapeCursor As Integer, bootFrames As Integer, readyFrames As Integer, firstBlock As Integer
Dim runAfterLoad As Boolean, playing As Boolean

Public Sub StopDeck()
    playing = False
    booting = False
    deckStatus = ""
    KeysAutoStop
End Sub

Public Sub Unmount()
    StopDeck
    ClearBlocks
End Sub

Public Function MountImage(fileTitle As String, content As String) As Boolean
    Dim ext As String = LCase(Right(fileTitle,4)), ok As Boolean
    Unmount
    imageBytes = content
    Select Case ext
        Case ".tap", ".tzx"
            ok = ScanTape(ext = ".tzx")
        Case ".trd"
            ok = ScanTRD()
        Case ".scl"
            ok = ScanSCL()
        Case ".dsk"
            ok = ScanDSK()
        Case Else
            mediaError = "Unknown Spectrum format"
    End Select
    imageBytes = ""
    If ok AndAlso MakeDirectory() Then Return True
    ClearBlocks
    Return False
End Function

Public Function QueueFile(idx As Integer, launchNow As Boolean) As Boolean
    If idx < 0 Or idx >= mediaCount Then Return RejectImage("Choose a file")
    Dim h As String = blockText(rowBlock(idx))
    Dim addr As Integer = HeaderWord(h,13), n As Integer = HeaderWord(h,11)
    If Asc(h) = 3 Then
        If addr < 16384 Or addr+n > 65536 Then Return RejectImage("CODE outside 48K RAM")
    Else
        If HeaderWord(h,15) > n Or n > 41500 Then Return RejectImage("Invalid BASIC size")
    End If
    CpuReset
    KeysClear
    StopDeck
    firstBlock = rowBlock(idx)
    tapeCursor = firstBlock
    runAfterLoad = launchNow
    booting = True
    bootFrames = 0
    readyFrames = 0
    deckStatus = "Booting 48K ROM..."
    Return True
End Function

Sub BootDeck()
    bootFrames += 1
    If bootFrames > 220 Then
        StopDeck
        deckStatus = "ROM boot timed out"
        Return
    End If
    ' PROG is assigned only after the power-on RAM test.
    If Rd16(23635) <> 23755 Or Rd16(23641) <> 23756 Or iff1 = 0 Then Return
    ' The splash screen consumes the first key until the editor is polling.
    readyFrames += 1
    If readyFrames < 8 Then Return
    booting = False
    playing = True
    Dim h As String = blockText(firstBlock), addr As Integer = HeaderWord(h,13)
    Dim payload As String = blockText(firstBlock+1), j As Integer
    If Asc(h) = 0 Then
        ' J is LOAD in keyword mode. The ROM owns variables and the editor.
        KeysType "j" & Chr(34) & Chr(34) & "|"
        deckStatus = "Loading BASIC..."
    Else
        For j = 1 To Len(payload)
            Wr addr+j-1, Asc(Mid(payload,j,1))
        Next
        tapeCursor += 2
        deckStatus = "Loaded CODE at " & Trim(Str(addr))
        If runAfterLoad Then
            halted = 0
            Push pc
            pc = addr
            deckStatus = "Started CODE at " & Trim(Str(addr))
        End If
    End If
End Sub

Public Sub ReadROMBlock()
    Dim dest As Integer = rg(8)*256 + rg(9), n As Integer = PairDE()
    Dim writing As Boolean = (rg(6) And FC) <> 0
    Dim j As Integer, v As Integer, lineNum As Integer, payload As String
    rg(6) = 0
    pc = Pop()
    tcnt += 32
    If tapeCursor >= blockCount Then
        deckStatus = "End of tape"
        Return
    End If
    j = tapeCursor
    tapeCursor += 1
    payload = blockText(j)
    If blockFlag(j) <> rg(7) Or Len(payload) <> n Or dest < 16384 Or dest+n > 65536 Then
        deckStatus = "ROM block mismatch"
        Return
    End If
    If j = firstBlock And n = 17 AndAlso Asc(payload) = 0 Then
        lineNum = HeaderWord(payload,13)
        If Not runAfterLoad Then lineNum = 32768
        If runAfterLoad And lineNum >= 32768 Then lineNum = 0
        payload = Left(payload,13) & WordString(lineNum) & Right(payload,2)
    End If
    For j = 1 To n
        v = Asc(Mid(payload,j,1))
        If writing Then
            Wr dest+j-1,v
        ElseIf Rd(dest+j-1) <> v Then
            deckStatus = "VERIFY failed"
            Return
        End If
    Next
    rg(8) = ((dest+n) \ 256) And 255
    rg(9) = (dest+n) And 255
    SetDE 0
    rg(7) = 0
    rg(6) = FC
    deckStatus = "Loaded block " & Trim(Str(tapeCursor)) & " / " & Trim(Str(blockCount))
End Sub

Public Sub DeckFrame()
    If playing Then
        RunFrame LD_BYTES
        Do While frameStopped
            ReadROMBlock
            ResumeFrame LD_BYTES
        Loop
    Else
        RunFrame
        If booting Then BootDeck
    End If
End Sub
