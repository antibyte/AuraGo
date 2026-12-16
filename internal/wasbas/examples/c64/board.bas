' board.bas - 6510 bus, 64 KiB of RAM, banked ROMs and memory-mapped peripherals.
' The VIC has its own view of memory. Writes through ROM always reach RAM.
Public Dim ram(65535) As Integer
Public Dim firmware(65535) As Integer
Public Dim glyph(4095) As Integer
Public Dim inkram(1023) As Integer
Public Dim vic(63) As Integer
Public Dim sid(31) As Integer
Public Dim cia(31) As Integer
Public Dim matrix(7) As Integer
Public Dim stick As Integer
Public Dim externalRom As Integer
Public Dim raster As Integer, lineTicks As Integer
Public Dim nmiPending As Integer, irqLine As Integer
Dim masks(1) As Integer, pending(1) As Integer
Dim counter(3) As Integer, latch(3) As Integer
Dim banks As Integer
Dim cia2Line As Integer

Public Function HexDigit(s As String) As Integer
    Return InStr("0123456789ABCDEF", UCase(s)) - 1
End Function

' Shared by the character generator and the editable program loader.
Public Sub HexBytes(dest() As Integer, at As Integer, s As String)
    Dim i As Integer
    For i = 1 To Len(s) - 1 Step 2
        If at < 0 Or at > UBound(dest) Then Return
        dest(at) = 16 * HexDigit(Mid(s, i, 1)) + HexDigit(Mid(s, i + 1, 1))
        at += 1
    Next
End Sub

Public Sub PowerOn()
    Dim i As Integer
    For i = 0 To 65535
        ram(i) = 0
    Next
    For i = 0 To 63
        vic(i) = 0
    Next
    For i = 0 To 31
        sid(i) = 0
        cia(i) = 0
    Next
    For i = 0 To 3
        counter(i) = 65535
        latch(i) = 65535
    Next
    For i = 0 To 1
        pending(i) = 0
        masks(i) = 0
    Next
    For i = 0 To 7
        matrix(i) = 255
    Next
    stick = 255
    ram(0) = 47
    ram(1) = 55
    banks = 7
    cia(0) = 255
    cia(2) = 255
    cia(16) = 3
    cia(18) = 63
    vic(17) = 27
    vic(22) = 8
    vic(24) = 21
    vic(32) = 14
    vic(33) = 6
    irqLine = 0
    cia2Line = 0
    nmiPending = 0
    raster = 0
    lineTicks = 0
End Sub

Sub InterruptLines()
    irqLine = (vic(25) And vic(26) And 15) Or (pending(0) And masks(0))
    Dim asserted As Integer = pending(1) And masks(1)
    If asserted <> 0 And cia2Line = 0 Then nmiPending = 1
    cia2Line = asserted
End Sub

Function CiaRead(reg As Integer) As Integer
    Dim chip As Integer = reg \ 16
    Dim idx As Integer = reg And 15
    Dim v As Integer, j As Integer, bitval As Integer, scan As Integer
    Select Case idx
        Case 0, 1
            v = cia(reg) Or (255 Xor cia(reg + 2))
            If chip = 0 Then
                scan = cia(0) Or (255 Xor cia(2))
                If idx = 0 Then v = v And stick
                bitval = 1
                For j = 0 To 7
                    If idx = 1 Then
                        If (scan And bitval) = 0 Then v = v And matrix(j)
                    Else
                        If ((255 Xor matrix(j)) And cia(3) And (255 Xor cia(1))) <> 0 Then v = v And (255 Xor bitval)
                    End If
                    bitval *= 2
                Next
            End If
            Return v
        Case 4 To 7
            v = counter(chip * 2 + (idx - 4) \ 2)
            If (reg And 1) = 1 Then Return v \ 256
            Return v And 255
        Case 13
            v = pending(chip)
            If (v And masks(chip)) <> 0 Then v = v Or 128
            pending(chip) = 0
            InterruptLines
            Return v
    End Select
    Return cia(reg)
End Function

Sub CiaWrite(reg As Integer, v As Integer)
    Dim chip As Integer = reg \ 16
    Dim idx As Integer = reg And 15
    Dim k As Integer
    Select Case idx
        Case 4 To 7
            k = chip * 2 + (idx - 4) \ 2
            If (idx And 1) = 0 Then
                latch(k) = (latch(k) And 65280) Or v
            Else
                latch(k) = (latch(k) And 255) Or (v * 256)
                If (cia(chip * 16 + 14 + (k And 1)) And 1) = 0 Then counter(k) = latch(k)
            End If
        Case 13
            If v >= 128 Then masks(chip) = masks(chip) Or (v And 31) Else masks(chip) = masks(chip) And (255 Xor v)
            InterruptLines
        Case 14, 15
            If (v And 16) <> 0 Then counter(chip * 2 + idx - 14) = latch(chip * 2 + idx - 14)
            v = v And 239
    End Select
    cia(reg) = v
End Sub

Public Function KernelOn() As Boolean
    Return (banks And 2) <> 0
End Function

Public Function Rd(ad As Integer) As Integer
    Dim a As Integer = ad And 65535
    Dim reg As Integer, v As Integer
    If a < 40960 Then
        If a = 1 Then Return (ram(1) And ram(0)) Or (23 And (255 Xor ram(0)))
        Return ram(a)
    End If
    If a >= 57344 And (banks And 2) <> 0 Then Return firmware(a)
    If a < 49152 And (banks And 3) = 3 And externalRom <> 0 Then Return firmware(a)
    If a < 53248 Or a >= 57344 Or (banks And 3) = 0 Then Return ram(a)
    If (banks And 4) = 0 Then Return glyph(a And 4095)
    If a < 54272 Then
        reg = a And 63
        If reg = 17 Then Return (vic(17) And 127) Or ((raster \ 256) * 128)
        If reg = 18 Then Return raster And 255
        If reg = 22 Then Return vic(reg) Or 192
        If reg = 24 Then Return vic(reg) Or 1
        If reg = 25 Then
            v = (vic(25) And 15) Or 112
            If (vic(25) And vic(26) And 15) <> 0 Then v = v Or 128
            Return v
        End If
        If reg >= 47 Then Return 255
        If reg = 26 Or reg >= 32 Then Return vic(reg) Or 240
        v = vic(reg)
        If reg = 30 Or reg = 31 Then vic(reg) = 0
        Return v
    End If
    If a < 55296 Then Return sid(a And 31)
    If a < 56320 Then Return inkram(a And 1023) Or 240
    If a < 56832 Then Return CiaRead(((a \ 256) And 1) * 16 + (a And 15))
    Return 255
End Function

Public Sub Wr(ad As Integer, value As Integer)
    Dim a As Integer = ad And 65535
    Dim v As Integer = value And 255
    Dim reg As Integer
    If a < 53248 Or a >= 57344 Or banks < 5 Then
        ram(a) = v
        If a < 2 Then banks = Rd(1) And 7
    ElseIf a < 54272 Then
        reg = a And 63
        If reg = 19 Or reg = 20 Or reg = 30 Or reg = 31 Or reg >= 47 Then Return
        If reg = 25 Then v = vic(25) And (255 Xor v)
        If reg = 26 Or reg >= 32 Then v = v And 15
        vic(reg) = v
        If reg = 25 Or reg = 26 Then InterruptLines
    ElseIf a < 55296 Then
        sid(a And 31) = v
    ElseIf a < 56320 Then
        inkram(a And 1023) = v And 15
    ElseIf a < 56832 Then
        reg = ((a \ 256) And 1) * 16 + (a And 15)
        CiaWrite reg, v
    End If
End Sub

Public Function WordAt(ad As Integer) As Integer
    Return Rd(ad) + 256 * Rd(ad + 1)
End Function

' Count PAL scan lines and approximate the CIA phi2 and chained timer modes.
Public Sub TickBoard(t As Integer)
    Dim j As Integer, k As Integer, chip As Integer, dec As Integer, pulse As Integer
    lineTicks += t
    Do While lineTicks >= 63
        lineTicks -= 63
        raster += 1
        If raster = 312 Then raster = 0
        If raster = vic(18) + (vic(17) And 128) * 2 Then
            vic(25) = vic(25) Or 1
            InterruptLines
        End If
    Loop
    If ((cia(14) Or cia(15) Or cia(30) Or cia(31)) And 1) = 0 Then Return
    For j = 0 To 3
        chip = j \ 2
        k = chip * 16 + 14 + (j And 1)
        If (j And 1) = 0 Then pulse = 0
        If (cia(k) And 1) <> 0 Then
            dec = t
            If (cia(k) And 32) <> 0 Then dec = 0
            If (j And 1) <> 0 And (cia(k) And 64) <> 0 Then dec = pulse
            counter(j) -= dec
            If counter(j) < 0 Then
                ' A short period can expire several times in one instruction.
                ' Timer B sees every pulse. A stopped one-shot retains its latch.
                pulse = 1
                If (cia(k) And 8) <> 0 Then
                    cia(k) = cia(k) And 254
                    counter(j) = latch(j)
                Else
                    pulse += (-1 - counter(j)) \ (latch(j) + 1)
                    counter(j) += pulse * (latch(j) + 1)
                End If
                pending(chip) = pending(chip) Or (1 + (j And 1))
                InterruptLines
            End If
        End If
    Next
End Sub
