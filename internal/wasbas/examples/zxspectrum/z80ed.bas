' z80ed.bas - the ED prefix: 16-bit ADC/SBC, NEG, RETN, IM, I/R loads, RRD/RLD, block moves and I/O
Import Memory
Import Z80regs
Import Z80alu
Import Z80xy

' ExecED runs the opcode that follows an ED prefix (undefined ones act as NOP).
Public Sub ExecED(op As Integer)
    Dim x As Integer = op \ 64
    Dim y As Integer
    If x = 1 Then
        EdMain op
    ElseIf x = 2 And (op And 32) <> 0 And (op And 7) <= 3 Then
        y = ((op \ 8) And 3)
        EdBlock y, op And 3
    Else
        tcnt += 8
    End If
End Sub

' EdMain handles ED 40..7F.
Sub EdMain(op As Integer)
    Dim y As Integer = (op \ 8) And 7
    Dim p As Integer = y \ 2
    Dim v As Integer, nn As Integer
    Select Case op And 7
        Case 0
            v = PortIn(PairBC())
            If y <> 6 Then rg(y) = v
            rg(6) = (rg(6) And FC) Or tszp(v)
            tcnt += 12
        Case 1
            v = 0
            If y <> 6 Then v = rg(y)
            PortOut PairBC(), v
            tcnt += 12
        Case 2
            If (y And 1) = 0 Then
                SetHL Sbc16(PairHL(), GetRP(p))
            Else
                SetHL Adc16(PairHL(), GetRP(p))
            End If
            tcnt += 15
        Case 3
            nn = Fetch16()
            If (y And 1) = 0 Then
                Wr16 nn, GetRP(p)
            Else
                SetRP p, Rd16(nn)
            End If
            tcnt += 20
        Case 4
            v = rg(7)
            SubFlags 0, v, 0, 1
            tcnt += 8
        Case 5
            pc = Pop()
            iff1 = iff2
            tcnt += 14
        Case 6
            tcnt += 8
            Select Case y And 3
                Case 2
                    im = 1
                Case 3
                    im = 2
                Case Else
                    im = 0
            End Select
        Case Else
            EdSpecial y
    End Select
End Sub

' EdSpecial is column 7: LD I,A / LD R,A / LD A,I / LD A,R / RRD / RLD.
Sub EdSpecial(y As Integer)
    Dim v As Integer, a As Integer
    tcnt += 9
    Select Case y
        Case 0
            ri = rg(7)
        Case 1
            rr = rg(7)
            r7 = rg(7) And 128
        Case 2, 3
            If y = 2 Then rg(7) = ri Else rg(7) = GetRR()
            rg(6) = (rg(6) And FC) Or tsz(rg(7))
            If iff2 <> 0 Then rg(6) = rg(6) Or FP
        Case 4, 5
            tcnt += 9
            a = PairHL()
            v = mem(a)
            If y = 4 Then
                Wr a, ((rg(7) And 15) * 16) Or (v \ 16)
                rg(7) = (rg(7) And 240) Or (v And 15)
            Else
                Wr a, ((v And 15) * 16) Or (rg(7) And 15)
                rg(7) = (rg(7) And 240) Or (v \ 16)
            End If
            rg(6) = (rg(6) And FC) Or tszp(rg(7))
    End Select
End Sub

' EdBlock runs LDI/LDD/LDIR/LDDR (z = 0), CPI.. (1), INI.. (2) and OUTI.. (3); k = 0..3 is I D IR DR.
Sub EdBlock(k As Integer, z As Integer)
    Dim dl As Integer = 1 - 2 * (k And 1)
    Dim hl As Integer = PairHL()
    Dim bc As Integer, v As Integer, n As Integer, f As Integer, again As Integer
    Select Case z
        Case 0
            v = mem(hl)
            Wr PairDE(), v
            n = (PairDE() + dl) And 65535
            SetDE n
            bc = (PairBC() - 1) And 65535
            SetBC bc
            n = v + rg(7)
            f = (rg(6) And (FS Or FZ Or FC)) Or (n And 8) Or ((n And 2) * 16)
            If bc <> 0 Then
                f = f Or FP
                again = 1
            End If
            rg(6) = f
        Case 1
            v = mem(hl)
            n = rg(7) - v
            bc = (PairBC() - 1) And 65535
            SetBC bc
            f = (rg(6) And FC) Or FN Or (tsz(n And 255) And (FS Or FZ)) Or (((rg(7) Xor v Xor n) And FH))
            n = n - (f And FH) \ 16
            f = f Or (n And 8) Or ((n And 2) * 16)
            If bc <> 0 Then
                f = f Or FP
                If (f And FZ) = 0 Then again = 1
            End If
            rg(6) = f
        Case 2
            v = PortIn(PairBC())
            Wr hl, v
            rg(0) = (rg(0) - 1) And 255
            n = v + ((rg(1) + dl) And 255)
            EdIoFlags v, n
            If rg(0) <> 0 Then again = 1
        Case Else
            v = mem(hl)
            rg(0) = (rg(0) - 1) And 255
            PortOut PairBC(), v
            n = v + ((hl + dl) And 255)
            EdIoFlags v, n
            If rg(0) <> 0 Then again = 1
    End Select
    n = (hl + dl) And 65535
    SetHL n
    If again <> 0 And k >= 2 Then
        pc = (pc - 2) And 65535
        tcnt += 21
    Else
        tcnt += 16
    End If
End Sub

' EdIoFlags sets the flags of INI/OUTI and friends from the byte v and the sum n.
Sub EdIoFlags(v As Integer, n As Integer)
    Dim f As Integer = tsz(rg(0)) Or ((v \ 128) * FN)
    If n > 255 Then f = f Or FH Or FC
    f = f Or tpar(((n And 7) Xor rg(0)) And 255)
    rg(6) = f
End Sub
