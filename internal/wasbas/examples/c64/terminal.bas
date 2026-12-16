' terminal.bas - a tiny replacement screen editor, independent of Commodore ROMs.
Import Board

Public Dim caret As Integer, pen As Integer
Public Dim typed As String
Dim blinking As Integer, saved As Integer, savedCol As Integer

Public Sub HideCursor()
    If blinking = 0 Then Return
    ram(1024 + caret) = saved
    inkram(caret) = savedCol
    blinking = 0
End Sub

Public Sub ShowCursor()
    If blinking <> 0 Then Return
    saved = ram(1024 + caret)
    savedCol = inkram(caret)
    ram(1024 + caret) = saved Xor 128
    inkram(caret) = pen
    blinking = 1
End Sub

Public Sub ClearPage()
    Dim i As Integer
    blinking = 0
    For i = 0 To 999
        ram(1024 + i) = 32
        inkram(i) = pen
    Next
    caret = 0
    typed = ""
End Sub

Sub ScrollPage()
    If caret < 1000 Then Return
    Dim i As Integer
    For i = 0 To 959
        ram(1024 + i) = ram(1064 + i)
        inkram(i) = inkram(i + 40)
    Next
    For i = 960 To 999
        ram(1024 + i) = 32
        inkram(i) = pen
    Next
    caret -= 40
End Sub

Public Sub NewRow()
    caret = (caret \ 40 + 1) * 40
    ScrollPage
End Sub

Public Sub PutChar(v As Integer)
    Select Case v
        Case 13
            NewRow
            Return
        Case 147
            ClearPage
            Return
        Case 19
            caret = 0
            Return
        Case 5, 28, 30, 31, 144, 156, 158, 159
            Select Case v
                Case 5
                    pen = 1
                Case 28
                    pen = 2
                Case 30
                    pen = 5
                Case 31
                    pen = 6
                Case 144
                    pen = 0
                Case 156
                    pen = 4
                Case 158
                    pen = 7
                Case 159
                    pen = 3
            End Select
            Return
        Case 64 To 95
            v -= 64
        Case 96 To 127
            v -= 32
        Case 160 To 191
            v -= 64
        Case 192 To 254
            v -= 128
        Case 0 To 31, 128 To 159
            Return
    End Select
    ram(1024 + caret) = v
    inkram(caret) = pen
    caret += 1
    ScrollPage
End Sub

Public Sub PutText(s As String)
    Dim i As Integer
    For i = 1 To Len(s)
        PutChar Asc(Mid(s,i,1))
    Next
End Sub

Public Sub Say(s As String)
    PutText s
    NewRow
End Sub

Public Sub ReadyPrompt()
    typed = ""
    If caret Mod 40 <> 0 Then NewRow
    Say "READY."
End Sub

Public Sub HomePage()
    pen = 14
    ClearPage
    caret = 45
    Say "**** COMMODORE 64  /  WASBAS ****"
    NewRow
    Say " 64K RAM SYSTEM   6510 CPU   PAL 50 HZ"
    NewRow
    Say " WASBAS MINI BASIC   V1.0"
    Say " F1  MACHINE CODE DEMO     F3  HELP"
    Say " F8  BOOT AURA BASIC + KERNAL ROM"
    Say " F6  TEST MACHINE AND ROM"
    NewRow
    ReadyPrompt
End Sub

Public Sub HelpPage()
    ClearPage
    pen = 3
    Say " C64  /  MINI BASIC + MACHINE MONITOR"
    NewRow
    pen = 14
    Say " PRINT 2+3*4       ? PEEK(53280)"
    Say " POKE 53280,0      CHANGE BORDER"
    Say " POKE 53281,6      CHANGE BACKGROUND"
    Say " POKE 1024,1       WRITE SCREEN CODE A"
    NewRow
    Say " 10 PRINT ""HELLO C64"""
    Say " 20 GOTO 10"
    Say " RUN    LIST    NEW    F4 BREAK"
    NewRow
    Say " WRITE A MACHINE PROGRAM IN HEX"
    Say " M C000 EE20D060   INC $D020 / RTS"
    Say " SYS 49152         EXECUTE IT"
    Say " D C000            DUMP EIGHT BYTES"
    NewRow
    Say " F1 DEMO   ARROWS MOVE   SPACE SOUND"
    Say " F2 RESET  F4 RETURN     ESC EXIT"
    Say " F6 TEST   F8 BOOT ROM  F4 LEAVE ROM"
    NewRow
    ReadyPrompt
End Sub
