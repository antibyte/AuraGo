' keyboard.bas - CIA1 keyboard matrix and active-low joystick port 2.
Import Board

Dim kmap(63) As Integer

Public Sub InitKeys()
    kmap(0) = KEY_BACKSPACE
    kmap(1) = KEY_ENTER
    kmap(2) = KEY_RIGHT
    kmap(3) = KEY_F7
    kmap(4) = KEY_F1
    kmap(5) = KEY_F3
    kmap(6) = KEY_F5
    kmap(7) = KEY_DOWN
    kmap(8) = KEY_3
    kmap(9) = KEY_W
    kmap(10) = KEY_A
    kmap(11) = KEY_4
    kmap(12) = KEY_Z
    kmap(13) = KEY_S
    kmap(14) = KEY_E
    kmap(15) = KEY_SHIFT
    kmap(16) = KEY_5
    kmap(17) = KEY_R
    kmap(18) = KEY_D
    kmap(19) = KEY_6
    kmap(20) = KEY_C
    kmap(21) = KEY_F
    kmap(22) = KEY_T
    kmap(23) = KEY_X
    kmap(24) = KEY_7
    kmap(25) = KEY_Y
    kmap(26) = KEY_G
    kmap(27) = KEY_8
    kmap(28) = KEY_B
    kmap(29) = KEY_H
    kmap(30) = KEY_U
    kmap(31) = KEY_V
    kmap(32) = KEY_9
    kmap(33) = KEY_I
    kmap(34) = KEY_J
    kmap(35) = KEY_0
    kmap(36) = KEY_M
    kmap(37) = KEY_K
    kmap(38) = KEY_O
    kmap(39) = KEY_N
    kmap(40) = KEY_EQUALS
    kmap(41) = KEY_P
    kmap(42) = KEY_L
    kmap(43) = KEY_MINUS
    kmap(44) = KEY_PERIOD
    kmap(45) = KEY_APOSTROPHE
    kmap(46) = KEY_LBRACKET
    kmap(47) = KEY_COMMA
    kmap(48) = KEY_BACKSLASH
    kmap(49) = KEY_RBRACKET
    kmap(50) = KEY_SEMICOLON
    kmap(51) = KEY_HOME
    kmap(52) = KEY_RSHIFT
    kmap(53) = KEY_EQUALS
    kmap(54) = KEY_GRAVE
    kmap(55) = KEY_SLASH
    kmap(56) = KEY_1
    kmap(57) = KEY_TAB
    kmap(58) = KEY_CTRL
    kmap(59) = KEY_2
    kmap(60) = KEY_SPACE
    kmap(61) = KEY_ALT
    kmap(62) = KEY_Q
    kmap(63) = KEY_ESCAPE
End Sub

Public Sub ScanMatrix()
    Dim row As Integer, bitval As Integer, col As Integer
    For row = 0 To 7
        matrix(row) = 255
        bitval = 1
        For col = 0 To 7
            If KeyDown(kmap(row * 8 + col)) Then matrix(row) -= bitval
            bitval *= 2
        Next
    Next
    If KeyDown(KEY_LEFT) Then matrix(0) = matrix(0) And 251
    If KeyDown(KEY_UP) Then matrix(0) = matrix(0) And 127
    If KeyDown(KEY_LEFT) Or KeyDown(KEY_UP) Then matrix(1) = matrix(1) And 127
    stick = 255
    If KeyDown(KEY_UP) Then stick -= 1
    If KeyDown(KEY_DOWN) Then stick -= 2
    If KeyDown(KEY_LEFT) Then stick -= 4
    If KeyDown(KEY_RIGHT) Then stick -= 8
    If KeyDown(KEY_SPACE) Then stick -= 16
End Sub

' The editor and ROM type-ahead bridge use the active PC layout.
Public Function NextKey() As Integer
    Dim s As String = InKey()
    If s = "" Then Return 0
    If Asc(s) = 0 Then
        s = InKey()
        Return 0
    End If
    Return Asc(UCase(s))
End Function

' Feed the normal ten-byte KERNAL queue. Never intercept the guest's GETIN,
' CHRIN, CHROUT or IRQ vectors. The ROM also scans CIA1 on real hardware.
Public Sub TypeAhead()
    Dim keycode As Integer
    If ram(&H0289) <> 10 Then Return
    Do While ram(&HC6) < 10
        keycode = NextKey()
        If keycode = 0 Then Return
        If keycode = 8 Then keycode = 20
        If keycode = 10 Then keycode = 13
        If keycode = 13 Or keycode = 20 Or (keycode >= 32 And keycode <= 95) Then
            ram(&H0277 + ram(&HC6)) = keycode
            ram(&HC6) += 1
        End If
    Loop
End Sub
