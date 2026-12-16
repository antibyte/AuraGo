' machine.bas - monitor calls, SYS return sentinel and a bounded PAL time slice.
Import Board
Import Cpu
Import Alu
Import Payload
Import OpenRom
Import Terminal
Import Keyboard

Public Dim activeCpu As Integer
Dim remaining As Integer

Public Sub BootMachine()
    PowerOn
    LoadFirmware
    LoadProgram
    ResetCpu
    activeCpu = 2
    remaining = 0
End Sub

' The open ROM executes on the emulated 6510, including I/O and BASIC.
' Mode 1 remains reserved for private firmware in payload.bas.
Public Sub BootOpenRom()
    PowerOn
    LoadOpenRom
    externalRom = 2
    LoadProgram
    ResetCpu
    activeCpu = 2
    remaining = 0
End Sub

Public Sub StartCode(addr As Integer)
    PushPC &HE01F
    pc = addr And 65535
    activeCpu = 1
    fault = -1
    remaining = 0
End Sub

' The built-in ROM supplies only these common KERNAL entry points.
' External ROMs run their own code at every address.
Sub MonitorCall()
    Select Case pc
        Case &HE020
            If activeCpu = 2 Then HomePage
            activeCpu = 0
            Return
        Case &HFFD2
            PutChar ra
        Case &HFFE4
            ra = NextKey()
            SetNZ ra
        Case &HFF81
            ClearPage
        Case &HFFF0
            If (flags And 1) <> 0 Then
                rx = caret \ 40
                ry = caret Mod 40
            Else
                caret = (rx Mod 25) * 40 + (ry Mod 40)
            End If
        Case &HFFED
            rx = 40
            ry = 25
        Case &HFFE1
            ra = 255
            If KeyDown(KEY_F4) Then ra = 0
            SetNZ ra
        Case &HFFBA, &HFFBD, &HFFCC
            flags = flags And 254
        Case Else
            Return
    End Select
    pc = (PullPC() + 1) And 65535
End Sub

Public Sub MachineFrame()
    remaining += 19656
    Do While remaining > 0
        If pc >= &HE000 And externalRom = 0 AndAlso KernelOn() Then
            MonitorCall
            If activeCpu = 0 Then Return
        End If
        CpuStep
        If fault >= 0 Then
            activeCpu = 0
            Return
        End If
        remaining -= ticks
    Loop
End Sub
