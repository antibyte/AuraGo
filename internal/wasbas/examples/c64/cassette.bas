' cassette.bas - standard C64 ROM recording, PAL/NTSC full pulses, TAP v0/v1.
Import ImageIO

Public Dim tapeCount As Integer
Public Dim tapePos(255) As Integer, tapeSize(255) As Integer, tapeAddr(255) As Integer
Public Dim tapeTitle(255) As String
Dim cursorByte As Integer, tapeVersion As Integer

' Classify the full period in units of eight clock cycles. Zero is a gap.
Function PulseWidth() As Integer
    If cursorByte >= Len(imageBytes) Then Return 0
    Dim w As Integer = Octet(cursorByte)
    cursorByte += 1
    If w = 0 And tapeVersion = 1 Then
        If cursorByte + 3 > Len(imageBytes) Then
            cursorByte = Len(imageBytes)
            Return 0
        End If
        w = Triple(cursorByte) \ 8
        cursorByte += 3
    End If
    If w < 30 Or w > 112 Then Return 0
    If w < 57 Then Return 1
    If w < 76 Then Return 2
    Return 3
End Function

' The long-medium marker has already been consumed. Bits are LSB first.
Function TapeByte() As Integer
    Dim j As Integer, a As Integer, b As Integer, odd As Integer
    Dim v As Integer, mask As Integer = 1
    For j = 0 To 8
        a = PulseWidth()
        b = PulseWidth()
        If a = 2 And b = 1 Then
            v += mask
            odd = 1 - odd
        ElseIf a <> 1 Or b <> 2 Then
            Return -1
        End If
        mask *= 2
    Next
    If odd = 0 Then Return -1
    Return v And 255
End Function

Function NextTapeByte() As Integer
    If PulseWidth() <> 3 OrElse PulseWidth() <> 2 Then Return -1
    Return TapeByte()
End Function

Public Function DecodeTape() As Boolean
    Dim j As Integer, v As Integer, n As Integer, check As Integer
    Dim addr As Integer, last As Integer, need As Integer, base As Integer
    Dim decoded As String, blockData As String, chunk As String, headerName As String
    Dim waiting As Boolean
    If Len(imageBytes) < 20 Or Left(imageBytes,12) <> "C64-TAPE-RAW" Then Return RejectImage("Invalid C64 TAP")
    tapeVersion = Octet(12)
    If tapeVersion > 1 Or Octet(13) <> 0 Then Return RejectImage("Use C64 TAP v0 or v1")
    If Octet(19) <> 0 Or Triple(16) <> Len(imageBytes)-20 Then Return RejectImage("Truncated C64 TAP")
    cursorByte = 20
    tapeCount = 0
    Do While cursorByte < Len(imageBytes)
        If PulseWidth() = 3 AndAlso PulseWidth() = 2 Then
            v = TapeByte()
            ' Primary sync $89..$81. The redundant $09..$01 copy is skipped.
            If v = 137 Or v = 9 Then
                base = v - 9
                For j = 8 To 1 Step -1
                    If NextTapeByte() <> base+j Then Exit For
                Next
                If j = 0 And base = 0 And n > 0 Then
                    ' Skip this copy as a unit, even if its payload happens to
                    ' contain the byte sequence of a new primary sync.
                    For j = 1 To n+1
                        If NextTapeByte() < 0 Then Exit For
                    Next
                ElseIf j = 0 And base = 128 Then
                    n = 192
                    If waiting Then n = need
                    check = 0
                    blockData = ""
                    chunk = ""
                    For j = 1 To n+1
                        v = NextTapeByte()
                        If v < 0 Then Return RejectImage("TAP pulse or parity error")
                        check = check Xor v
                        If j <= n Then chunk = chunk & Chr(v)
                        If Len(chunk) = 256 Then
                            blockData = blockData & chunk
                            chunk = ""
                        End If
                    Next
                    If check <> 0 Then Return RejectImage("TAP checksum error")
                    blockData = blockData & chunk
                    If waiting Then
                        tapePos(tapeCount) = Len(decoded)
                        tapeSize(tapeCount) = need
                        tapeAddr(tapeCount) = addr
                        tapeTitle(tapeCount) = headerName
                        decoded = decoded & blockData
                        tapeCount += 1
                        waiting = False
                    Else
                        If tapeCount = 256 Then Return RejectImage("Too many tape files")
                        v = Asc(blockData)
                        If v = 5 Then Exit Do
                        If v <> 1 And v <> 3 Then Return RejectImage("Unsupported TAP record")
                        addr = Asc(Mid(blockData,2,1)) + 256 * Asc(Mid(blockData,3,1))
                        last = Asc(Mid(blockData,4,1)) + 256 * Asc(Mid(blockData,5,1))
                        If last = 0 Then last = 65536
                        need = last-addr
                        If need <= 0 Then Return RejectImage("Invalid TAP range")
                        headerName = SafeName(Mid(blockData,6,16))
                        waiting = True
                    End If
                End If
            End If
        End If
    Loop
    If waiting Or tapeCount = 0 Then Return RejectImage("No complete ROM tape file")
    imageBytes = decoded
    Return True
End Function
