' Commodore 64 - a 6510, banked RAM, VIC-II, CIA keyboard and SID-style audio.
' F1 runs NIGHT FLIGHT at $C000. Steer with arrows and hold Space for sound.
' F2 resets, F3 opens help, F4 breaks, F6 tests, F8 boots the ROM, Esc exits.
' Try PRINT 2+3*4, POKE 53280,0 or type a numbered program and RUN.
' This example ships its own mini BASIC and font. See payload.bas for ROMs.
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

Screen 768, 536
CpuTables
MakeFont
InitVideo
InitKeys
BootMachine

Dim tlast As Integer = Millisecs()
Dim bankedTime As Integer = 20
Dim tnow As Integer, frames As Integer, j As Integer, v As Integer
Dim action As Integer, flash As Integer, previous As Integer
Dim legend(3) As String, status As String
legend(0) = "F1  DEMO"
legend(1) = "F2  RESET"
legend(2) = "F3  HELP"
legend(3) = "F4  BREAK"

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

Do
    HideCursor
    If KeyHit(KEY_ESCAPE) Then End
    action = 0
    If KeyHit(KEY_F1) Then action = 1
    If KeyHit(KEY_F2) Then action = 2
    If KeyHit(KEY_F3) Then action = 3
    If KeyHit(KEY_F4) Then action = 4
    If KeyHit(KEY_F8) Then action = 5
    If KeyHit(KEY_F6) Then action = 6
    If MouseHit(1) AndAlso MouseY() >= 488 Then
        If MouseX() >= 106 And MouseX() < 240 Then
            If externalRom = 2 Then action = 6 Else action = 5
        End If
        If MouseX() >= 240 Then action = 1 + (MouseX() - 240) \ 132
    End If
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
        If checkState <> 1 And checkState <> 2 Then TypeAhead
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

    ' A separate control strip leaves all 40 columns and 25 rows to the guest.
    Rect 0,480,768,56,&H171822
    Rect 0,480,768,2,&H373A49
    Rect 16,505,6,6,&HFF5355
    TextSize 16
    DrawText 32,499,"C64",&HF3EAD9
    For j = 0 To 4
        Rect 75 + j*4,499,4,16,pal(2+j)
    Next
    status = "F8  ROM"
    If runningBasic Then status = "RUN"
    If activeCpu <> 0 Then status = "PC $" & HexText(pc,4)
    If externalRom = 2 Then status = "F6  TEST"
    If checkState = 1 Or checkState = 2 Then status = "TESTING"
    If checkState = 3 Then status = "PASS 16/16"
    If checkState = -1 Then status = "TEST FAILED"
    If checkState = -2 Then status = "TIMEOUT"
    TextSize 14
    DrawText 111,500,status,&HABB0C3
    For j = 0 To 3
        Rect 244+j*132,494,116,31,&H0E0F16
        Rect 244+j*132,491,116,31,&H373947
        If action = j+1 Then Rect 244+j*132,491,116,31,&H574EC8
        DrawText 257+j*132,500,legend(j),&HF4EBDD
    Next
    Flip
Loop
