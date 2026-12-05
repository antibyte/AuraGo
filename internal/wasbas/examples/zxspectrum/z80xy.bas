' z80xy.bas - prefix-aware operands: HL or IX/IY, the (HL)/(IX+d) address, register pairs, conditions
Import Memory
Import Z80regs

' GetXH / SetXH read and write HL, or IX / IY under a DD / FD prefix.
Public Function GetXH() As Integer
    Return rg(rmapt(po + 4)) * 256 + rg(rmapt(po + 5))
End Function

Public Sub SetXH(v As Integer)
    rg(rmapt(po + 4)) = (v \ 256) And 255
    rg(rmapt(po + 5)) = v And 255
End Sub

' EA returns the address of the (HL) operand; under a prefix it reads the displacement.
Public Function EA() As Integer
    If pfx = 0 Then Return PairHL()
    Dim d As Integer = FetchS()
    tcnt += 8
    Return (GetXH() + d) And 65535
End Function

' GetRP reads BC, DE, HL (or IX/IY) or SP by the p field.
Public Function GetRP(p As Integer) As Integer
    Select Case p
        Case 0
            Return PairBC()
        Case 1
            Return PairDE()
        Case 2
            Return GetXH()
    End Select
    Return sp
End Function

Public Sub SetRP(p As Integer, v As Integer)
    Select Case p
        Case 0
            SetBC v
        Case 1
            SetDE v
        Case 2
            SetXH v
        Case Else
            sp = v And 65535
    End Select
End Sub

' GetRP2 / SetRP2 are the PUSH/POP pairs: the fourth one is AF.
Public Function GetRP2(p As Integer) As Integer
    If p = 3 Then Return rg(7) * 256 + rg(6)
    Return GetRP(p)
End Function

Public Sub SetRP2(p As Integer, v As Integer)
    If p = 3 Then
        rg(7) = (v \ 256) And 255
        rg(6) = v And 255
    Else
        SetRP p, v
    End If
End Sub

' Cond tests the condition y (NZ Z NC C PO PE P M); 1 = true.
Public Function Cond(y As Integer) As Integer
    Dim r As Integer
    Select Case y \ 2
        Case 0
            r = rg(6) And FZ
        Case 1
            r = rg(6) And FC
        Case 2
            r = rg(6) And FP
        Case Else
            r = rg(6) And FS
    End Select
    If (y And 1) = 0 Then
        If r = 0 Then Return 1
        Return 0
    End If
    If r <> 0 Then Return 1
    Return 0
End Function
