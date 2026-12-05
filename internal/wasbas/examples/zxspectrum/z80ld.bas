' z80ld.bas - Z80 opcode columns 00..7F: jumps, 16-bit loads, INC/DEC, LD r,n, accumulator ops, LD r,r'
Import Memory
Import Z80regs
Import Z80alu
Import Z80xy

' ExecX0 runs opcodes 00..3F (x = 0).
Public Sub ExecX0(op As Integer)
    Dim y As Integer = (op \ 8) And 7
    Dim p As Integer = y \ 2
    Dim q As Integer = y And 1
    Dim a As Integer, v As Integer
    Select Case op And 7
        Case 0
            X0Jump y
        Case 1
            If q = 0 Then
                SetRP p, Fetch16()
                tcnt += 10
            Else
                SetXH Add16(GetXH(), GetRP(p))
                tcnt += 11
            End If
        Case 2
            X0Store y
        Case 3
            If q = 0 Then
                SetRP p, (GetRP(p) + 1) And 65535
            Else
                SetRP p, (GetRP(p) - 1) And 65535
            End If
            tcnt += 6
        Case 4
            If y = 6 Then
                a = EA()
                Wr a, Inc8(mem(a))
                tcnt += 11
            Else
                SetR y, Inc8(GetR(y))
                tcnt += 4
            End If
        Case 5
            If y = 6 Then
                a = EA()
                Wr a, Dec8(mem(a))
                tcnt += 11
            Else
                SetR y, Dec8(GetR(y))
                tcnt += 4
            End If
        Case 6
            If y = 6 Then
                a = EA()
                v = Fetch8()
                Wr a, v
                tcnt += 10
                If pfx <> 0 Then tcnt -= 3
            Else
                SetR y, Fetch8()
                tcnt += 7
            End If
        Case Else
            If y < 4 Then
                RotA y
            ElseIf y = 4 Then
                Daa
            Else
                MiscA y
            End If
            tcnt += 4
    End Select
End Sub

' X0Jump is column 0: NOP, EX AF,AF', DJNZ, JR and JR cc.
Sub X0Jump(y As Integer)
    Dim d As Integer, t As Integer
    Select Case y
        Case 0
            tcnt += 4
        Case 1
            t = rg(6)
            rg(6) = rg2(6)
            rg2(6) = t
            t = rg(7)
            rg(7) = rg2(7)
            rg2(7) = t
            tcnt += 4
        Case 2
            d = FetchS()
            rg(0) = (rg(0) - 1) And 255
            If rg(0) <> 0 Then
                pc = (pc + d) And 65535
                tcnt += 13
            Else
                tcnt += 8
            End If
        Case 3
            d = FetchS()
            pc = (pc + d) And 65535
            tcnt += 12
        Case Else
            d = FetchS()
            If Cond(y - 4) <> 0 Then
                pc = (pc + d) And 65535
                tcnt += 12
            Else
                tcnt += 7
            End If
    End Select
End Sub

' X0Store is column 2: LD (BC),A / (DE),A / (nn),HL / (nn),A and the loads back.
Sub X0Store(y As Integer)
    Dim p As Integer = y \ 2
    Dim q As Integer = y And 1
    Dim nn As Integer
    Select Case p
        Case 0, 1
            If p = 0 Then nn = PairBC() Else nn = PairDE()
            If q = 0 Then Wr nn, rg(7) Else rg(7) = mem(nn)
            tcnt += 7
        Case 2
            nn = Fetch16()
            If q = 0 Then Wr16 nn, GetXH() Else SetXH Rd16(nn)
            tcnt += 16
        Case Else
            nn = Fetch16()
            If q = 0 Then Wr nn, rg(7) Else rg(7) = mem(nn)
            tcnt += 13
    End Select
End Sub

' ExecX1 runs opcodes 40..7F: LD r,r' and HALT.
Public Sub ExecX1(op As Integer)
    Dim y As Integer = (op \ 8) And 7
    Dim z As Integer = op And 7
    Dim a As Integer
    If y = 6 And z = 6 Then
        halted = 1
        tcnt += 4
    ElseIf z = 6 Then
        a = EA()
        rg(y) = mem(a)
        tcnt += 7
    ElseIf y = 6 Then
        a = EA()
        Wr a, rg(z)
        tcnt += 7
    Else
        SetR y, GetR(z)
        tcnt += 4
    End If
End Sub
