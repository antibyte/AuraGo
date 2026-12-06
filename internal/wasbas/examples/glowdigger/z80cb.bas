' z80cb.bas - the CB prefix (rotates, shifts, BIT, RES, SET) and the DDCB / FDCB forms
Import Memory
Import Z80regs
Import Z80alu
Import Z80xy

' CbOp applies a rotate/shift (x = 0), RES (x = 2) or SET (x = 3) to v.
Public Function CbOp(x As Integer, y As Integer, v As Integer) As Integer
    Select Case x
        Case 0
            Return RotOp(y, v)
        Case 2
            Return v And (255 - pw2(y))
    End Select
    Return v Or pw2(y)
End Function

' ExecCB runs the opcode that follows a CB prefix.
Public Sub ExecCB(op As Integer)
    Dim x As Integer = op \ 64
    Dim y As Integer = (op \ 8) And 7
    Dim z As Integer = op And 7
    Dim a As Integer, v As Integer
    If z = 6 Then
        a = PairHL()
        v = mem(a)
        If x = 1 Then
            BitTest y, v
            tcnt += 12
        Else
            Wr a, CbOp(x, y, v)
            tcnt += 15
        End If
    Else
        If x = 1 Then
            BitTest y, rg(z)
        Else
            rg(z) = CbOp(x, y, rg(z))
        End If
        tcnt += 8
    End If
End Sub

' ExecXCB runs DD CB d op / FD CB d op: the operand is (IX+d) or (IY+d).
Public Sub ExecXCB()
    Dim d As Integer = FetchS()
    Dim op As Integer = Fetch8()
    Dim x As Integer = op \ 64
    Dim y As Integer = (op \ 8) And 7
    Dim z As Integer = op And 7
    Dim a As Integer = (GetXH() + d) And 65535
    Dim v As Integer = mem(a)
    Dim r As Integer
    If x = 1 Then
        BitTest y, v
        tcnt += 16
    Else
        r = CbOp(x, y, v)
        Wr a, r
        If z <> 6 Then rg(z) = r
        tcnt += 19
    End If
End Sub
