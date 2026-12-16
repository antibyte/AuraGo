' alu.bas - NMOS 6510 registers, stack, status flags and decimal arithmetic.
Import Board

Public Dim pc As Integer, sp As Integer
Public Dim ra As Integer, rx As Integer, ry As Integer
Public Dim flags As Integer, ticks As Integer, fault As Integer
Public Const carryFlag = 1
Public Const zeroFlag = 2
Public Const irqMask = 4
Public Const decimalFlag = 8
Public Const overflowFlag = 64
Public Const negativeFlag = 128

Public Sub ResetCpu()
    ra = 0
    rx = 0
    ry = 0
    sp = 253
    flags = 36
    pc = WordAt(65532)
    ticks = 0
    fault = -1
End Sub

Public Sub StackPut(v As Integer)
    ram(256 + sp) = v And 255
    sp = (sp - 1) And 255
End Sub

Public Function StackGet() As Integer
    sp = (sp + 1) And 255
    Return ram(256 + sp)
End Function

Public Sub PushPC(v As Integer)
    StackPut ((v And 65535) \ 256)
    StackPut v
End Sub

Public Function PullPC() As Integer
    Dim lo As Integer = StackGet()
    Return lo + 256 * StackGet()
End Function

Public Sub TakeVector(vector As Integer, brk As Integer)
    PushPC pc
    StackPut flags Or 32 Or brk
    flags = flags Or irqMask
    pc = WordAt(vector)
End Sub

' The internal status always has bit 5 set. B is synthesized only for PHP and BRK.
Public Sub SetNZ(v As Integer)
    flags = (flags And 125) Or (v And 128)
    If (v And 255) = 0 Then flags = flags Or zeroFlag
End Sub

Public Sub Compare8(lhs As Integer, rhs As Integer)
    flags = flags And 254
    If lhs >= rhs Then flags = flags Or carryFlag
    SetNZ lhs - rhs
End Sub

Public Sub Add8(v As Integer)
    Dim c As Integer = flags And 1
    Dim sum As Integer = ra + v + c
    Dim lo As Integer
    flags = flags And 60
    If (sum And 255) = 0 Then flags = flags Or zeroFlag
    If (flags And decimalFlag) <> 0 Then
        lo = (ra And 15) + (v And 15) + c
        If lo > 9 Then lo = ((lo + 6) And 15) + 16
        sum = (ra And 240) + (v And 240) + lo
    End If
    flags = flags Or (sum And 128)
    If ((ra Xor sum) And (v Xor sum) And 128) <> 0 Then flags = flags Or overflowFlag
    If (flags And decimalFlag) <> 0 And sum >= 160 Then sum += 96
    If sum > 255 Then flags = flags Or carryFlag
    ra = sum And 255
End Sub

Public Sub Sub8(v As Integer)
    Dim borrow As Integer = 1 - (flags And 1)
    Dim d As Integer = ra - v - borrow
    Dim lo As Integer
    flags = flags And 60
    If d >= 0 Then flags = flags Or carryFlag
    If ((ra Xor v) And (ra Xor d) And 128) <> 0 Then flags = flags Or overflowFlag
    SetNZ d
    If (flags And decimalFlag) <> 0 Then
        lo = (ra And 15) - (v And 15) - borrow
        If lo < 0 Then lo = ((lo - 6) And 15) - 16
        d = (ra And 240) - (v And 240) + lo
        If d < 0 Then d -= 96
    End If
    ra = d And 255
End Sub

Public Function Shift8(kind As Integer, v As Integer) As Integer
    Dim c As Integer = flags And 1
    flags = flags And 254
    If kind < 2 Then
        flags = flags Or (v \ 128)
        v = (v * 2) And 255
        If kind = 1 Then v = v Or c
    Else
        flags = flags Or (v And 1)
        v = v \ 2
        If kind = 3 Then v = v Or (128 * c)
    End If
    SetNZ v
    Return v
End Function

' An NMOS read-modify-write sends the old byte to the bus before the
' result. This matters even if RAM ends up unchanged, e.g. ASL $D019.
Public Function ReadModify(ad As Integer) As Integer
    Dim oldByte As Integer = Rd(ad)
    Wr ad, oldByte
    Return oldByte
End Function

Sub RotateAnd(v As Integer)
    Dim masked As Integer = ra And v
    ra = (masked \ 2) Or ((flags And 1) * 128)
    flags = flags And 60
    SetNZ ra
    If ((masked Xor (masked \ 2)) And 64) <> 0 Then flags = flags Or overflowFlag
    If (flags And decimalFlag) <> 0 Then
        If (masked And 15) + (masked And 1) > 5 Then ra = (ra And 240) Or ((ra + 6) And 15)
        If (masked And 240) + (masked And 16) > 80 Then
            ra = (ra + 96) And 255
            flags = flags Or carryFlag
        End If
    ElseIf (ra And 64) <> 0 Then
        flags = flags Or carryFlag
    End If
End Sub

Public Sub Combined(op As Integer, ad As Integer)
    Dim kind As Integer = op \ 32
    Dim v As Integer
    Select Case op
        Case &H0B, &H2B
            ra = ra And Rd(ad)
            flags = (flags And 254) Or (ra \ 128)
        Case &H4B
            ra = Shift8(2, ra And Rd(ad))
            Return
        Case &H6B
            RotateAnd Rd(ad)
            Return
        Case &HCB
            v = Rd(ad)
            Compare8 ra And rx, v
            rx = ((ra And rx) - v) And 255
            Return
        Case &HEB
            Sub8 Rd(ad)
            Return
        Case Else
            If kind = 4 Then
                Wr ad, ra And rx
                Return
            End If
            If kind = 5 Then
                ra = Rd(ad)
                If op = &HBB Then
                    ra = ra And sp
                    sp = ra
                End If
                rx = ra
            Else
                v = ReadModify(ad)
                If kind < 4 Then
                    v = Shift8(kind, v)
                ElseIf kind = 6 Then
                    v = (v - 1) And 255
                Else
                    v = (v + 1) And 255
                End If
                Wr ad, v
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
                    Case 6
                        Compare8 ra, v
                        Return
                    Case 7
                        Sub8 v
                        Return
                End Select
            End If
    End Select
    SetNZ ra
End Sub
