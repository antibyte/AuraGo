' cpu.bas - 151 documented and 86 additional NMOS instructions.
Import Board
Import Alu

Dim mode(255) As Integer, cycles(255) As Integer
Dim testBit(3) As Integer

Sub RowTable(base As Integer, modes As String, costs As String)
    Dim i As Integer
    For i = 0 To 15
        mode(base+i) = InStr("iA#zxywXYpqjr", Mid(modes,i+1,1))
        cycles(base+i) = Asc(Mid(costs,i+1,1)) - 48
    Next
End Sub

' i implied, A accumulator, # immediate, z/x/y zero page, w/X/Y absolute,
' p (zp,X), q (zp),Y, j indirect JMP, r relative. Trap JAM and unstable opcodes.
Public Sub CpuTables()
    RowTable &H00, "ip-pzzzzi#A#wwww", "7608335532224466"
    RowTable &H10, "rq-qxxxxiYiYXXXX", "2508446624274477"
    RowTable &H20, "wp-pzzzzi#A#wwww", "6608335542224466"
    RowTable &H30, "rq-qxxxxiYiYXXXX", "2508446624274477"
    RowTable &H40, "ip-pzzzzi#A#wwww", "6608335532223466"
    RowTable &H50, "rq-qxxxxiYiYXXXX", "2508446624274477"
    RowTable &H60, "ip-pzzzzi#A#jwww", "6608335542225466"
    RowTable &H70, "rq-qxxxxiYiYXXXX", "2508446624274477"
    RowTable &H80, "#p#pzzzzi#i-wwww", "2626333322204444"
    RowTable &H90, "rq--xxyyiYi--X--", "2600444425200500"
    RowTable &HA0, "#p#pzzzzi#i-wwww", "2626333322204444"
    RowTable &HB0, "rq-qxxyyiYiYXXYY", "2505444424244444"
    RowTable &HC0, "#p#pzzzzi#i#wwww", "2628335522224466"
    RowTable &HD0, "rq-qxxxxiYiYXXXX", "2508446624274477"
    RowTable &HE0, "#p#pzzzzi#i#wwww", "2628335522224466"
    RowTable &HF0, "rq-qxxxxiYiYXXXX", "2508446624274477"
    testBit(0) = negativeFlag
    testBit(1) = overflowFlag
    testBit(2) = carryFlag
    testBit(3) = zeroFlag
End Sub

Function Fetch8() As Integer
    Dim v As Integer = Rd(pc)
    pc = (pc + 1) And 65535
    Return v
End Function

Function Address(m As Integer, op As Integer) As Integer
    Dim a As Integer, b As Integer, idx As Integer
    If m < 3 Then Return 0
    If m = 3 Then
        a = pc
        pc = (pc + 1) And 65535
        Return a
    End If
    a = Fetch8()
    Select Case m
        Case 4
            Return a
        Case 5
            Return (a + rx) And 255
        Case 6
            Return (a + ry) And 255
        Case 10, 11
            If m = 10 Then a = (a + rx) And 255
            b = Rd(a) + 256 * Rd((a + 1) And 255)
            If m = 10 Then Return b
            idx = ry
        Case 13
            If a >= 128 Then a -= 256
            Return (pc + a) And 65535
        Case Else
            b = a + 256 * Fetch8()
            If m = 7 Then Return b
            ' NMOS JMP ($xxff) reads the high byte from $xx00.
            If m = 12 Then Return Rd(b) + 256 * Rd((b And 65280) Or ((b + 1) And 255))
            If m = 8 Then idx = rx Else idx = ry
    End Select
    If (b And 255) + idx > 255 And op <> &H91 And op <> &H99 And op <> &H9D And cycles(op) < 7 Then ticks += 1
    Return (b + idx) And 65535
End Function

Sub GroupOne(kind As Integer, ad As Integer)
    If kind = 4 Then
        Wr ad, ra
        Return
    End If
    Dim v As Integer = Rd(ad)
    Select Case kind
        Case 0
            ra = ra Or v
        Case 1
            ra = ra And v
        Case 2
            ra = ra Xor v
        Case 3
            Add8 v
            Return
        Case 5
            ra = v
        Case 6
            Compare8 ra, v
            Return
        Case 7
            Sub8 v
            Return
    End Select
    SetNZ ra
End Sub

Sub Execute(op As Integer, ad As Integer)
    Dim v As Integer
    If (op And 3) = 3 Then
        Combined op, ad
        Return
    End If
    If op = &H89 Then Return
    If (op And 3) = 1 Then
        GroupOne op \ 32, ad
        Return
    End If
    If (op And 31) = 16 Then
        If ((flags And testBit(op \ 64)) <> 0) = ((op And 32) <> 0) Then
            ticks += 1
            If (pc And 65280) <> (ad And 65280) Then ticks += 1
            pc = ad
        End If
        Return
    End If
    Select Case op
        Case &H00
            pc = (pc + 1) And 65535
            TakeVector 65534, 16
        Case &H20
            PushPC pc - 1
            pc = ad
        Case &H40
            flags = (StackGet() And 239) Or 32
            pc = PullPC()
        Case &H60
            pc = (PullPC() + 1) And 65535
        Case &H4C, &H6C
            pc = ad
        Case &H08
            StackPut flags Or 48
        Case &H28
            flags = (StackGet() And 239) Or 32
        Case &H48
            StackPut ra
        Case &H68
            ra = StackGet()
            SetNZ ra
        Case &H18
            flags = flags And 254
        Case &H38
            flags = flags Or 1
        Case &H58
            flags = flags And 251
        Case &H78
            flags = flags Or 4
        Case &HB8
            flags = flags And 191
        Case &HD8
            flags = flags And 247
        Case &HF8
            flags = flags Or 8
        Case &H24, &H2C
            v = Rd(ad)
            flags = (flags And 61) Or (v And 192)
            If (ra And v) = 0 Then flags = flags Or zeroFlag
        Case &H0A, &H2A, &H4A, &H6A
            ra = Shift8(op \ 32, ra)
        Case &H06, &H16, &H0E, &H1E, &H26, &H36, &H2E, &H3E, &H46, &H56, &H4E, &H5E, &H66, &H76, &H6E, &H7E
            Wr ad, Shift8(op \ 32, ReadModify(ad))
        Case &H04, &H44, &H64, &H14, &H34, &H54, &H74, &HD4, &HF4, &H0C, &H1C, &H3C, &H5C, &H7C, &HDC, &HFC
            v = Rd(ad)
        Case &H84, &H94, &H8C
            Wr ad, ry
        Case &H86, &H96, &H8E
            Wr ad, rx
        Case &HA0, &HA4, &HB4, &HAC, &HBC
            ry = Rd(ad)
            SetNZ ry
        Case &HA2, &HA6, &HB6, &HAE, &HBE
            rx = Rd(ad)
            SetNZ rx
        Case &H8A
            ra = rx
            SetNZ ra
        Case &H98
            ra = ry
            SetNZ ra
        Case &H9A
            sp = rx
        Case &HBA
            rx = sp
            SetNZ rx
        Case &HA8
            ry = ra
            SetNZ ry
        Case &HAA
            rx = ra
            SetNZ rx
        Case &H88, &HC8
            If op = &H88 Then ry = (ry - 1) And 255 Else ry = (ry + 1) And 255
            SetNZ ry
        Case &HCA, &HE8
            If op = &HCA Then rx = (rx - 1) And 255 Else rx = (rx + 1) And 255
            SetNZ rx
        Case &HC0, &HC4, &HCC
            Compare8 ry, Rd(ad)
        Case &HE0, &HE4, &HEC
            Compare8 rx, Rd(ad)
        Case &HC6, &HD6, &HCE, &HDE, &HE6, &HF6, &HEE, &HFE
            v = ReadModify(ad)
            If op < &HE0 Then v -= 1 Else v += 1
            Wr ad, v
            SetNZ v
    End Select
End Sub

Public Sub CpuStep()
    Dim op As Integer, ad As Integer
    ticks = 7
    If nmiPending <> 0 Then
        nmiPending = 0
        TakeVector 65530, 0
    ElseIf irqLine <> 0 And (flags And irqMask) = 0 Then
        TakeVector 65534, 0
    Else
        op = Fetch8()
        ticks = cycles(op)
        If ticks = 0 Then
            fault = op
            Return
        End If
        ad = Address(mode(op), op)
        Execute op, ad
    End If
    TickBoard ticks
End Sub
