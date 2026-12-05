' z80alu.bas - Z80 arithmetic, logic, rotate, bit and DAA operations with their flags
Import Z80regs

' Alu8 runs ALU operation y (ADD ADC SUB SBC AND XOR OR CP) on A with the operand v.
Public Sub Alu8(y As Integer, v As Integer)
    Dim a As Integer = rg(7)
    Dim r As Integer, f As Integer
    Select Case y
        Case 0
            r = a + v
            f = ((a Xor v Xor r) And FH) Or (((a Xor r) And (v Xor r) And 128) \ 32)
            rg(7) = r And 255
            rg(6) = f Or tsz(r And 255) Or ((r \ 256) And 1)
        Case 1
            r = a + v + (rg(6) And 1)
            f = ((a Xor v Xor r) And FH) Or (((a Xor r) And (v Xor r) And 128) \ 32)
            rg(7) = r And 255
            rg(6) = f Or tsz(r And 255) Or ((r \ 256) And 1)
        Case 2
            SubFlags a, v, 0, 1
        Case 3
            SubFlags a, v, rg(6) And 1, 1
        Case 4
            rg(7) = a And v
            rg(6) = tszp(rg(7)) Or FH
        Case 5
            rg(7) = a Xor v
            rg(6) = tszp(rg(7))
        Case 6
            rg(7) = a Or v
            rg(6) = tszp(rg(7))
        Case Else
            SubFlags a, v, 0, 0
            rg(6) = (rg(6) And 215) Or (v And 40)
    End Select
End Sub

' SubFlags computes a - v - c, sets the flags and stores the result in A when keep = 1.
Public Sub SubFlags(a As Integer, v As Integer, c As Integer, keep As Integer)
    Dim r As Integer = a - v - c
    Dim f As Integer = ((a Xor v Xor r) And FH) Or (((a Xor v) And (a Xor r) And 128) \ 32) Or FN
    If r < 0 Then f = f Or FC
    rg(6) = f Or tsz(r And 255)
    If keep <> 0 Then rg(7) = r And 255
End Sub

' Inc8 / Dec8 return v + 1 / v - 1 and set the flags (carry stays).
Public Function Inc8(v As Integer) As Integer
    Dim r As Integer = (v + 1) And 255
    Dim f As Integer = (rg(6) And FC) Or tsz(r)
    If (r And 15) = 0 Then f = f Or FH
    If r = 128 Then f = f Or FP
    rg(6) = f
    Return r
End Function

Public Function Dec8(v As Integer) As Integer
    Dim r As Integer = (v - 1) And 255
    Dim f As Integer = (rg(6) And FC) Or tsz(r) Or FN
    If (r And 15) = 15 Then f = f Or FH
    If r = 127 Then f = f Or FP
    rg(6) = f
    Return r
End Function

' Add16 / Adc16 / Sbc16 combine two 16-bit values and set the flags.
Public Function Add16(h As Integer, d As Integer) As Integer
    Dim r As Integer = h + d
    rg(6) = (rg(6) And (FS Or FZ Or FP)) Or (((h Xor d Xor r) \ 256) And FH) Or ((r \ 256) And 40) Or ((r \ 65536) And 1)
    Return r And 65535
End Function

Public Function Adc16(h As Integer, d As Integer) As Integer
    Dim r As Integer = h + d + (rg(6) And 1)
    Dim f As Integer = (((h Xor d Xor r) \ 256) And FH) Or (((r Xor h) And (r Xor d) And 32768) \ 8192) Or ((r \ 256) And 40) Or ((r \ 65536) And 1)
    If (r And 32768) <> 0 Then f = f Or FS
    If (r And 65535) = 0 Then f = f Or FZ
    rg(6) = f
    Return r And 65535
End Function

Public Function Sbc16(h As Integer, d As Integer) As Integer
    Dim r As Integer = h - d - (rg(6) And 1)
    Dim f As Integer = (((h Xor d Xor r) And 4096) \ 256) Or (((h Xor d) And (h Xor r) And 32768) \ 8192) Or (((r And 65535) \ 256) And 40) Or FN
    If r < 0 Then f = f Or FC
    If (r And 32768) <> 0 Then f = f Or FS
    If (r And 65535) = 0 Then f = f Or FZ
    rg(6) = f
    Return r And 65535
End Function

' RotOp rotates or shifts v (RLC RRC RL RR SLA SRA SLL SRL) and sets all flags.
Public Function RotOp(y As Integer, v As Integer) As Integer
    Dim r As Integer, c As Integer
    Select Case y
        Case 0
            c = v \ 128
            r = ((v * 2) And 255) Or c
        Case 1
            c = v And 1
            r = (v \ 2) Or (c * 128)
        Case 2
            c = v \ 128
            r = ((v * 2) And 255) Or (rg(6) And 1)
        Case 3
            c = v And 1
            r = (v \ 2) Or ((rg(6) And 1) * 128)
        Case 4
            c = v \ 128
            r = (v * 2) And 255
        Case 5
            c = v And 1
            r = (v \ 2) Or (v And 128)
        Case 6
            c = v \ 128
            r = ((v * 2) And 255) Or 1
        Case Else
            c = v And 1
            r = v \ 2
    End Select
    rg(6) = tszp(r) Or c
    Return r
End Function

' RotA is RLCA / RRCA / RLA / RRA: like RotOp, but S Z P stay and H N clear.
Public Sub RotA(y As Integer)
    Dim f0 As Integer = rg(6)
    Dim r As Integer = RotOp(y, rg(7))
    rg(7) = r
    rg(6) = (f0 And (FS Or FZ Or FP)) Or (rg(6) And FC) Or (r And 40)
End Sub

' BitTest sets the flags of BIT y, v.
Public Sub BitTest(y As Integer, v As Integer)
    Dim f As Integer = (rg(6) And FC) Or FH Or (v And 40)
    If (v And pw2(y)) = 0 Then
        f = f Or FZ Or FP
    ElseIf y = 7 Then
        f = f Or FS
    End If
    rg(6) = f
End Sub

' Daa adjusts A after a BCD add or subtract.
Public Sub Daa()
    Dim a As Integer = rg(7)
    Dim f As Integer = rg(6)
    Dim t As Integer = 0
    Dim cf As Integer = f And FC
    Dim hf As Integer
    If (f And FH) <> 0 Or (a And 15) > 9 Then t = 6
    If cf <> 0 Or a > 153 Then
        t = t Or 96
        cf = FC
    End If
    If (f And FN) <> 0 Then
        If (f And FH) <> 0 And (a And 15) < 6 Then hf = FH
        a = (a - t) And 255
    Else
        If (a And 15) > 9 Then hf = FH
        a = (a + t) And 255
    End If
    rg(7) = a
    rg(6) = tszp(a) Or (f And FN) Or hf Or cf
End Sub

' MiscA is CPL, SCF and CCF (y = 5, 6, 7 of the 07h column).
Public Sub MiscA(y As Integer)
    Dim f As Integer = rg(6)
    Select Case y
        Case 5
            rg(7) = rg(7) Xor 255
            rg(6) = (f And (FS Or FZ Or FP Or FC)) Or FH Or FN Or (rg(7) And 40)
        Case 6
            rg(6) = (f And (FS Or FZ Or FP)) Or FC Or (rg(7) And 40)
        Case Else
            rg(6) = (f And (FS Or FZ Or FP)) Or ((f And FC) * 16) Or (rg(7) And 40)
            If (f And FC) = 0 Then rg(6) = rg(6) Or FC
    End Select
End Sub
