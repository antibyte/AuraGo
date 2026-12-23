' emulator.bas - the C64 monitor, keyboard and 50 Hz frame scheduler.
Import Board
Import Alu
Import Cpu
Import Machine
Import Charset
Import Keyboard
Import Terminal
Import Video
Import Audio
Import Expressions
Import Mini
Import Flight

Import Panel
Import C64Media

Dim tlast As Integer, bankedTime As Integer
Public Dim action As Integer
Dim flash As Integer

Public Sub InitSystem()
    CpuTables
    MakeFont
    InitVideo
    InitKeys
    BootMachine
    bankedTime = 20
    tlast = Millisecs()
End Sub

Public Sub LoadSelection(launchNow As Boolean)
    runningBasic = False
    QueueProgram loadAddress, loadBytes, launchNow
    bankedTime = 20
End Sub

' Break returns from a program without erasing the numbered BASIC listing.
Sub BreakProgram()
    activeCpu = 0
    runningBasic = False
    Wr 0,47
    Wr 1,55
    vic(17) = 27
    vic(21) = 0
    vic(22) = 8
    vic(24) = 21
    vic(32) = 14
    vic(33) = 6
    cia(16) = 3
    sid(24) = 0
    pen = 14
    ResetCpu
    ClearPage
End Sub

Public Sub RenderMachine()
    Dim tnow As Integer, frames As Integer, j As Integer, v As Integer
    Dim previous As Integer, status As String
    HideCursor
    If KeyHit(KEY_ESCAPE) Then End
    If KeyHit(KEY_F1) Then action = 1
    If KeyHit(KEY_F2) Then action = 2
    If KeyHit(KEY_F3) Then action = 3
    If KeyHit(KEY_F4) Then action = 4
    If KeyHit(KEY_F8) Then action = 5
    If KeyHit(KEY_F6) Then action = 6
    If action <> 0 Then notice = ""
    If action = 6 Then
        runningBasic = False
        StartDiagnostic
        bankedTime = 20
    ElseIf action = 5 Or (action = 2 And externalRom = 2) Then
        runningBasic = False
        BootOpenRom
        bankedTime = 20
    ElseIf action = 2 Then
        NewProgram
        BootMachine
        bankedTime = 20
    ElseIf action > 0 And externalRom <> 1 Then
        If externalRom = 2 Then
            MakeFont
            BootMachine
        End If
        BreakProgram
        If action = 1 Then
            LaunchFlight
            bankedTime = 20
        ElseIf action = 3 Then
            HelpPage
        Else
            Say "BREAK"
            ReadyPrompt
        End If
    End If

    ' Poll the matrix independently of the character queue for guest programs.
    If externalRom = 2 Then
        If checkState <> 1 And checkState <> 2 And Len(pendingProgram) = 0 Then TypeAhead
    ElseIf activeCpu <> 0 Then
        ScanMatrix
    End If
    If activeCpu = 0 And Not runningBasic And checkState <> -2 Then
        For j = 1 To 32
            v = NextKey()
            If v = 0 Then Exit For
            EditorKey v
            flash = 0
            If activeCpu <> 0 Or runningBasic Then Exit For
        Next
    End If
    If runningBasic Then RunLines
    tnow = Millisecs()
    bankedTime += Min(60, Max(0, tnow - tlast))
    tlast = tnow
    frames = Min(3, bankedTime \ 20)
    bankedTime = bankedTime Mod 20
    previous = activeCpu
    For j = 1 To frames
        If activeCpu = 0 Then Exit For
        MachineFrame
    Next
    If previous <> 0 And activeCpu = 0 Then
        If fault >= 0 Then
            status = "?OPCODE $" & HexText(fault,2) & " AT $" & HexText((pc - 1) And 65535,4)
            BreakProgram
            Say status
            ReadyPrompt
        ElseIf previous = 1 And Not runningBasic Then
            ReadyPrompt
        End If
    End If
    UpdateSound
    flash = (flash + frames) Mod 40
    If activeCpu = 0 And Not runningBasic And flash < 20 Then ShowCursor
    ShowVideo

    status = "Mini BASIC"
    If runningBasic Then status = "RUN"
    If activeCpu <> 0 Then status = "PC $" & HexText(pc,4)
    If externalRom = 2 Then status = "Aura BASIC"
    If checkState = 1 Or checkState = 2 Then status = "TESTING"
    If checkState = 3 Then status = "PASS 16/16"
    If checkState = -1 Then status = "TEST FAILED"
    If checkState = -2 Then status = "TIMEOUT"
    If programStatus <> "" Then status = programStatus
    GuiSet "MachineState", "Caption", "C64    /    " & status & "       " & notice
    action = 0
End Sub
