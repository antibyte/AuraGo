' machine.bas - monitor calls, SYS return sentinel and a bounded PAL time slice.
Import Board
Import Expressions
Import Cpu
Import Alu
Import Payload
Import OpenRom
Import Terminal
Import Keyboard

Public Dim activeCpu As Integer
Dim remaining As Integer
Public Dim checkState As Integer
Dim checkFrames As Integer
Public Dim pendingProgram As String
Public Dim programStatus As String
Dim programAddress As Integer
Dim autoStart As Boolean

Public Sub BootMachine()
    pendingProgram = ""
    programStatus = ""
    checkState = 0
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
    pendingProgram = ""
    programStatus = ""
    checkState = 0
    PowerOn
    LoadOpenRom
    externalRom = 2
    LoadProgram
    ResetCpu
    activeCpu = 2
    remaining = 0
End Sub

' Install only after the open ROM has finished clearing memory. Both RUN and
' SYS go through the keyboard buffer, just like commands typed at READY.
Public Sub QueueProgram(addr As Integer, content As String, launch As Boolean)
    BootOpenRom
    programAddress = addr
    pendingProgram = content
    autoStart = launch
    checkFrames = 0
    programStatus = "Booting Aura BASIC..."
End Sub

Sub TransferProgram()
    Dim j As Integer, finishAddr As Integer, commandText As String
    checkFrames += 1
    If checkFrames > 300 Then
        programStatus = "ROM boot timed out"
        pendingProgram = ""
        Return
    End If
    If WordAt(43) <> 2049 Or WordAt(45) <> 2051 Or ram(&H0289) <> 10 Then Return
    finishAddr = programAddress + Len(pendingProgram)
    For j = 1 To Len(pendingProgram)
        ram(programAddress+j-1) = Asc(Mid(pendingProgram,j,1))
    Next
    pendingProgram = ""
    If programAddress = &H0801 Then
        For j = 45 To 49 Step 2
            ram(j) = finishAddr And 255
            ram(j+1) = (finishAddr \ 256) And 255
        Next
        commandText = "RUN"
    Else
        commandText = "SYS" & Trim(Str(programAddress))
    End If
    programStatus = "Loaded $" & HexText(programAddress,4) & "  /  " & commandText
    If autoStart Then
        commandText = commandText & Chr(13)
        For j = 1 To Len(commandText)
            ram(&H0276+j) = Asc(Mid(commandText,j,1))
        Next
        ram(198) = Len(commandText)
        programStatus = "Started $" & HexText(programAddress,4)
    End If
End Sub

' Cold boot first. The ROM consumes RUN through its own keyboard queue.
' The PRG writes a final marker. A stuck boot or BASIC error cannot pass.
Public Sub StartDiagnostic()
    BootOpenRom
    checkFrames = 0
    checkState = 1
End Sub

Sub DiagnosticFrame()
    checkFrames += 1
    If checkState = 1 Then
        If WordAt(43) = 2049 And WordAt(45) = 2051 And ram(&H0289) = 10 Then
            LoadDiagnostic
            checkState = 2
        End If
    ElseIf ram(&HC000) = 165 Then
        checkState = 3
    ElseIf ram(&HC000) = 255 Then
        checkState = -1
    End If
    If checkFrames >= 300 And (checkState = 1 Or checkState = 2) Then
        checkState = -2
        vic(32) = 2
        activeCpu = 0
    End If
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
            If checkState = 1 Or checkState = 2 Then checkState = -1
            activeCpu = 0
            Return
        End If
        remaining -= ticks
    Loop
    If checkState = 1 Or checkState = 2 Then DiagnosticFrame
    If Len(pendingProgram) > 0 Then TransferProgram
End Sub
