' z80.bas - Z80 instruction step (prefix handling, columns 80..FF), interrupt and the frame loop
Import Memory
Import Z80regs
Import Z80alu
Import Z80xy
Import Z80cb
Import Z80ed
Import Z80ld

' ExecX2 runs opcodes 80..BF: ALU operation y on A with register or (HL) z.
Sub ExecX2(op As Integer)
    Dim z As Integer = op And 7
    Dim y As Integer = (op \ 8) And 7
    If z = 6 Then
        Alu8 y, mem(EA())
        tcnt += 7
    Else
        Alu8 y, GetR(z)
        tcnt += 4
    End If
End Sub

' ExecX3 runs opcodes C0..FF (the prefixes CB DD ED FD never arrive here).
Sub ExecX3(op As Integer)
    Dim y As Integer = (op \ 8) And 7
    Dim p As Integer = y \ 2
    Dim q As Integer = y And 1
    Dim nn As Integer
    Select Case op And 7
        Case 0
            tcnt += 5
            If Cond(y) <> 0 Then
                pc = Pop()
                tcnt += 6
            End If
        Case 1
            If q = 0 Then
                SetRP2 p, Pop()
                tcnt += 10
            Else
                X3Column1 p
            End If
        Case 2
            nn = Fetch16()
            If Cond(y) <> 0 Then pc = nn
            tcnt += 10
        Case 3
            X3Misc y
        Case 4
            nn = Fetch16()
            tcnt += 10
            If Cond(y) <> 0 Then
                Push pc
                pc = nn
                tcnt += 7
            End If
        Case 5
            If q = 0 Then
                Push GetRP2(p)
                tcnt += 11
            Else
                nn = Fetch16()
                Push pc
                pc = nn
                tcnt += 17
            End If
        Case 6
            Alu8 y, Fetch8()
            tcnt += 7
        Case Else
            Push pc
            pc = y * 8
            tcnt += 11
    End Select
End Sub

' X3Column1 is RET, EXX, JP (HL) and LD SP,HL.
Sub X3Column1(p As Integer)
    Dim i As Integer, t As Integer
    Select Case p
        Case 0
            pc = Pop()
            tcnt += 10
        Case 1
            For i = 0 To 5
                t = rg(i)
                rg(i) = rg2(i)
                rg2(i) = t
            Next
            tcnt += 4
        Case 2
            pc = GetXH()
            tcnt += 4
        Case Else
            sp = GetXH()
            tcnt += 6
    End Select
End Sub

' X3Misc is column 3: JP nn, OUT/IN (n), EX (SP),HL, EX DE,HL, DI, EI.
Sub X3Misc(y As Integer)
    Dim n As Integer, v As Integer, t As Integer
    Select Case y
        Case 0
            pc = Fetch16()
            tcnt += 10
        Case 2
            n = Fetch8()
            PortOut rg(7) * 256 + n, rg(7)
            tcnt += 11
        Case 3
            n = Fetch8()
            rg(7) = PortIn(rg(7) * 256 + n)
            tcnt += 11
        Case 4
            v = Rd16(sp)
            Wr16 sp, GetXH()
            SetXH v
            tcnt += 19
        Case 5
            t = PairDE()
            SetDE PairHL()
            SetHL t
            tcnt += 4
        Case 6
            iff1 = 0
            iff2 = 0
            tcnt += 4
        Case Else
            iff1 = 1
            iff2 = 1
            eid = 1
            tcnt += 4
    End Select
End Sub

' CpuStep executes one instruction including its DD / FD / ED / CB prefixes.
Public Sub CpuStep()
    Dim op As Integer
    eid = 0
    If halted <> 0 Then
        tcnt += 4
        rr += 1
        Return
    End If
    pfx = 0
    po = 0
    op = OpFetch()
    Do While op = 221 Or op = 253
        If op = 221 Then pfx = 1 Else pfx = 2
        po = pfx * 8
        tcnt += 4
        op = OpFetch()
    Loop
    Select Case op \ 64
        Case 0
            ExecX0 op
        Case 1
            ExecX1 op
        Case 2
            ExecX2 op
        Case Else
            If op = 203 Then
                If pfx = 0 Then ExecCB OpFetch() Else ExecXCB
            ElseIf op = 237 Then
                pfx = 0
                po = 0
                ExecED OpFetch()
            Else
                ExecX3 op
            End If
    End Select
End Sub

' Interrupt accepts a maskable interrupt (IM 0 and IM 1 act as RST 38h).
Public Sub Interrupt()
    halted = 0
    iff1 = 0
    iff2 = 0
    rr += 1
    Push pc
    If im < 2 Then
        pc = 56
        tcnt += 13
    Else
        pc = Rd16(ri * 256 + 255)
        tcnt += 19
    End If
End Sub

' RunFrame executes one video frame of 69 888 T-states with the interrupt at its start.
Public Sub RunFrame(Optional stopPC As Integer = -1)
    intp = 1
    ResumeFrame stopPC
End Sub

' A caller may service a ROM routine at an instruction boundary, then resume
' with the remaining T-states and without generating a second interrupt.
Public Dim frameStopped As Boolean
Public Sub ResumeFrame(stopPC As Integer)
    frameStopped = False
    Do While tcnt < FRAMET
        If intp <> 0 Then
            If iff1 <> 0 And eid = 0 Then
                Interrupt
                intp = 0
            ElseIf tcnt >= 32 Then
                intp = 0
            End If
        End If
        If halted <> 0 And intp = 0 Then
            tcnt = FRAMET
        Else
            If pc = stopPC Then
                frameStopped = True
                Return
            End If
            CpuStep
        End If
    Loop
    tcnt = tcnt - FRAMET
End Sub
