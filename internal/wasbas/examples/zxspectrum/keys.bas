' keys.bas - PC keyboard to Spectrum key matrix, and the F1 auto-typer (a queue of key chords)
Import Memory

' A key code is row * 8 + bit of the half-row matrix.
Const KCAPS = 0
Const KSYM = 57
Const KENTER = 48
Const KSPACE = 56
Const KQMAX = 1023

Dim kpc(63) As Integer
Dim kc1(63) As Integer
Dim kc2(63) As Integer
Dim kn As Integer
Dim lcode(25) As Integer
Dim dcode(9) As Integer
Dim kbit(7) As Integer

Dim qa(KQMAX) As Integer
Dim qb(KQMAX) As Integer
Dim qn As Integer
Dim qpos As Integer
Dim qtick As Integer

' AddKey registers one PC key with one or two matrix keys (c2 = -1 when single).
Sub AddKey(pck As Integer, c1 As Integer, c2 As Integer)
    kpc(kn) = pck
    kc1(kn) = c1
    kc2(kn) = c2
    kn += 1
End Sub

Sub AddLetter(idx As Integer, pck As Integer, code As Integer)
    lcode(idx) = code
    AddKey pck, code, -1
End Sub

Sub AddDigit(idx As Integer, pck As Integer, code As Integer)
    dcode(idx) = code
    AddKey pck, code, -1
End Sub

' KeysInit builds the key tables.
Public Sub KeysInit()
    Dim i As Integer, m As Integer = 1
    For i = 0 To 7
        kbit(i) = m
        m = m * 2
    Next
    AddLetter 0, KEY_A, 8
    AddLetter 1, KEY_B, 60
    AddLetter 2, KEY_C, 3
    AddLetter 3, KEY_D, 10
    AddLetter 4, KEY_E, 18
    AddLetter 5, KEY_F, 11
    AddLetter 6, KEY_G, 12
    AddLetter 7, KEY_H, 52
    AddLetter 8, KEY_I, 42
    AddLetter 9, KEY_J, 51
    AddLetter 10, KEY_K, 50
    AddLetter 11, KEY_L, 49
    AddLetter 12, KEY_M, 58
    AddLetter 13, KEY_N, 59
    AddLetter 14, KEY_O, 41
    AddLetter 15, KEY_P, 40
    AddLetter 16, KEY_Q, 16
    AddLetter 17, KEY_R, 19
    AddLetter 18, KEY_S, 9
    AddLetter 19, KEY_T, 20
    AddLetter 20, KEY_U, 43
    AddLetter 21, KEY_V, 4
    AddLetter 22, KEY_W, 17
    AddLetter 23, KEY_X, 2
    AddLetter 24, KEY_Y, 44
    AddLetter 25, KEY_Z, 1
    AddDigit 0, KEY_0, 32
    AddDigit 1, KEY_1, 24
    AddDigit 2, KEY_2, 25
    AddDigit 3, KEY_3, 26
    AddDigit 4, KEY_4, 27
    AddDigit 5, KEY_5, 28
    AddDigit 6, KEY_6, 36
    AddDigit 7, KEY_7, 35
    AddDigit 8, KEY_8, 34
    AddDigit 9, KEY_9, 33
    AddKey KEY_ENTER, KENTER, -1
    AddKey KEY_SPACE, KSPACE, -1
    AddKey KEY_SHIFT, KCAPS, -1
    AddKey KEY_RSHIFT, KCAPS, -1
    AddKey KEY_CTRL, KSYM, -1
    AddKey KEY_RCTRL, KSYM, -1
    AddKey KEY_ALT, KSYM, -1
    AddKey KEY_BACKSPACE, KCAPS, 32
    AddKey KEY_LEFT, KCAPS, 28
    AddKey KEY_DOWN, KCAPS, 36
    AddKey KEY_UP, KCAPS, 35
    AddKey KEY_RIGHT, KCAPS, 34
    AddKey KEY_COMMA, KSYM, 59
    AddKey KEY_PERIOD, KSYM, 58
    AddKey KEY_MINUS, KSYM, 51
    AddKey KEY_EQUALS, KSYM, 49
    AddKey KEY_SEMICOLON, KSYM, 41
    AddKey KEY_APOSTROPHE, KSYM, 40
    AddKey KEY_SLASH, KSYM, 4
End Sub

' Press clears the matrix bit of one key (active low).
Sub Press(code As Integer)
    If code < 0 Then Return
    Dim row As Integer = code \ 8
    keyrow(row) = keyrow(row) And (255 - kbit(code And 7))
End Sub

' KeysScan rebuilds the matrix from the PC keys and the auto-typer, and the Kempston byte joy
' (arrows = right 1, left 2, down 4, up 8; TAB = fire 16).
Public Sub KeysScan()
    Dim i As Integer
    KeysClear
    For i = 0 To kn - 1
        If KeyDown(kpc(i)) Then
            Press kc1(i)
            Press kc2(i)
        End If
    Next
    joy = 0
    If KeyDown(KEY_RIGHT) Then joy = joy Or 1
    If KeyDown(KEY_LEFT) Then joy = joy Or 2
    If KeyDown(KEY_DOWN) Then joy = joy Or 4
    If KeyDown(KEY_UP) Then joy = joy Or 8
    If KeyDown(KEY_TAB) Then joy = joy Or 16
    If qpos < qn Then
        If qtick < 3 Then
            Press qa(qpos)
            Press qb(qpos)
        End If
        qtick += 1
        If qtick >= 7 Then
            qtick = 0
            qpos += 1
        End If
    End If
End Sub

' QChord appends one chord (two matrix keys; -1 = none, both -1 = a pause).
Sub QChord(a As Integer, b As Integer)
    If qn <= KQMAX Then
        qa(qn) = a
        qb(qn) = b
        qn += 1
    End If
End Sub

' QText appends text as key chords. Letters, digits and space are single keys; the rest:
' , : - = + * ( ) > < " ; /  use SYMBOL SHIFT; ~ TO, ^ STEP, # THEN, @ CIRCLE, | ENTER, ` pause.
Sub QText(s As String)
    Dim i As Integer, c As Integer
    For i = 1 To Len(s)
        c = Asc(Mid(s, i, 1))
        If c >= 97 And c <= 122 Then
            QChord lcode(c - 97), -1
        ElseIf c >= 48 And c <= 57 Then
            QChord dcode(c - 48), -1
        Else
            QSymbol c
        End If
    Next
End Sub

Sub QSymbol(c As Integer)
    Select Case c
        Case 32
            QChord KSPACE, -1
        Case 124
            QChord KENTER, -1
            QChord -1, -1
            QChord -1, -1
        Case 96
            QChord -1, -1
        Case 44
            QChord KSYM, 59
        Case 58
            QChord KSYM, 1
        Case 45
            QChord KSYM, 51
        Case 61
            QChord KSYM, 49
        Case 43
            QChord KSYM, 50
        Case 42
            QChord KSYM, 60
        Case Else
            QSymbol2 c
    End Select
End Sub

Sub QSymbol2(c As Integer)
    Select Case c
        Case 40
            QChord KSYM, 34
        Case 41
            QChord KSYM, 33
        Case 62
            QChord KSYM, 20
        Case 60
            QChord KSYM, 19
        Case 34
            QChord KSYM, 40
        Case 59
            QChord KSYM, 41
        Case 47
            QChord KSYM, 4
        Case Else
            QSymbol3 c
    End Select
End Sub

Sub QSymbol3(c As Integer)
    Select Case c
        Case 126
            QChord KSYM, 11
        Case 94
            QChord KSYM, 10
        Case 35
            QChord KSYM, 12
        Case 64
            QChord KCAPS, KSYM
            QChord KSYM, 52
    End Select
End Sub

Public Sub KeysType(s As String)
    qn = 0
    qpos = 0
    qtick = 0
    QText s
End Sub

' KeysAutoRun queues a small original program (NEW, a line fan, circles) and RUN.
Public Sub KeysAutoRun()
    KeysType "a|`"
    QText "10 b1|"
    QText "20 v|"
    QText "30 fi=0~255^8|"
    QText "40 q0,0:wi,175|"
    QText "50 ni|"
    QText "60 fi=10~80^14|"
    QText "70 @128,88,i|"
    QText "80 ni|"
    QText "r|"
End Sub

' KeysAutoStop drops whatever the auto-typer still has queued.
Public Sub KeysAutoStop()
    qpos = qn
End Sub

' KeysBusy is 1 while the auto-typer still has chords queued.
Public Function KeysBusy() As Integer
    If qpos < qn Then Return 1
    Return 0
End Function
