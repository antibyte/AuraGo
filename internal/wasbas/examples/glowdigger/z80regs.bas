' z80regs.bas - Z80 register file, flag tables, fetch and stack helpers shared by every CPU module
Import Memory

' Flag bits of F.
Public Const FS = 128
Public Const FZ = 64
Public Const FH = 16
Public Const FP = 4
Public Const FN = 2
Public Const FC = 1

' rg holds B C D E H L F A (0..7) then IXH IXL IYH IYL (8..11); rg(6) is F, never an operand.
Public Dim rg(11) As Integer
Public Dim rg2(7) As Integer
Public Dim sp As Integer
Public Dim pc As Integer
Public Dim ri As Integer
Public Dim rr As Integer
Public Dim r7 As Integer
Public Dim iff1 As Integer
Public Dim iff2 As Integer
Public Dim im As Integer
Public Dim halted As Integer
Public Dim eid As Integer
Public Dim intp As Integer
Public Dim pfx As Integer
Public Dim po As Integer

' Flag tables: sign/zero/undocumented bits, parity, and both together.
Public Dim tsz(255) As Integer
Public Dim tpar(255) As Integer
Public Dim tszp(255) As Integer
Public Dim rmapt(23) As Integer
Public Dim pw2(7) As Integer

' CpuTables fills the flag tables and the operand maps once.
Public Sub CpuTables()
    Dim i As Integer, b As Integer, n As Integer, m As Integer
    For i = 0 To 255
        tsz(i) = (i And 168)
        If i = 0 Then tsz(i) = tsz(i) Or FZ
        n = 0
        m = 1
        For b = 0 To 7
            If (i And m) <> 0 Then n = n + 1
            pw2(b) = m
            m = m * 2
        Next
        tpar(i) = 0
        If (n And 1) = 0 Then tpar(i) = FP
        tszp(i) = tsz(i) Or tpar(i)
    Next
    For i = 0 To 7
        rmapt(i) = i
        rmapt(8 + i) = i
        rmapt(16 + i) = i
    Next
    rmapt(12) = 8
    rmapt(13) = 9
    rmapt(20) = 10
    rmapt(21) = 11
End Sub

' CpuReset puts the CPU in the power-on state the ROM expects.
Public Sub CpuReset()
    Dim i As Integer
    For i = 0 To 11
        rg(i) = 255
    Next
    For i = 0 To 7
        rg2(i) = 255
    Next
    sp = 65535
    pc = 0
    ri = 0
    rr = 0
    r7 = 0
    iff1 = 0
    iff2 = 0
    im = 0
    halted = 0
    eid = 0
    intp = 0
    pfx = 0
    po = 0
End Sub

' Fetch8 reads the byte at PC and advances.
Public Function Fetch8() As Integer
    Dim v As Integer = mem(pc)
    pc = (pc + 1) And 65535
    Return v
End Function

' Fetch16 reads the word at PC and advances.
Public Function Fetch16() As Integer
    Dim v As Integer = mem(pc) + mem((pc + 1) And 65535) * 256
    pc = (pc + 2) And 65535
    Return v
End Function

' FetchS reads a signed displacement byte.
Public Function FetchS() As Integer
    Dim v As Integer = mem(pc)
    pc = (pc + 1) And 65535
    If v > 127 Then v = v - 256
    Return v
End Function

' OpFetch reads an opcode byte (an M1 cycle: R counts up).
Public Function OpFetch() As Integer
    Dim v As Integer = mem(pc)
    pc = (pc + 1) And 65535
    rr = rr + 1
    Return v
End Function

' GetR / SetR access B C D E H L A; with a DD/FD prefix 4 and 5 are the index halves.
Public Function GetR(i As Integer) As Integer
    Return rg(rmapt(po + i))
End Function

Public Sub SetR(i As Integer, v As Integer)
    rg(rmapt(po + i)) = v And 255
End Sub

' Push and Pop work on the stack.
Public Sub Push(v As Integer)
    sp = (sp - 2) And 65535
    Wr16 sp, v
End Sub

Public Function Pop() As Integer
    Dim v As Integer = Rd16(sp)
    sp = (sp + 2) And 65535
    Return v
End Function

' Plain register pairs, never replaced by IX/IY.
Public Function PairBC() As Integer
    Return rg(0) * 256 + rg(1)
End Function

Public Function PairDE() As Integer
    Return rg(2) * 256 + rg(3)
End Function

Public Function PairHL() As Integer
    Return rg(4) * 256 + rg(5)
End Function

Public Sub SetBC(v As Integer)
    rg(0) = (v \ 256) And 255
    rg(1) = v And 255
End Sub

Public Sub SetDE(v As Integer)
    rg(2) = (v \ 256) And 255
    rg(3) = v And 255
End Sub

Public Sub SetHL(v As Integer)
    rg(4) = (v \ 256) And 255
    rg(5) = v And 255
End Sub

' GetRR reads R with its top bit.
Public Function GetRR() As Integer
    Return r7 Or (rr And 127)
End Function
