' hardware.bas - byte-addressable RAM, packed screen and graphics banks.
Import Values
Public Dim ram(65535) As Integer, rom(17151) As Integer
Public Dim palette(255) As Integer, shadow(16383) As Integer, bitmap As Integer
Public Dim frameNo As Integer, hz As Integer, held(15) As Integer, pressed(15) As Boolean
Public Dim muted As Boolean, waitingForAudio As Boolean, cartId As String
Public Dim camX As Integer, camY As Integer, lastX As Integer, lastY As Integer
Public Dim rseed As Integer, wantsReset As Boolean, stopped As Boolean
Public Dim padKey(15) As Integer

Public Function HexN(s As String) As Integer
    Dim i As Integer, v As Integer
    For i = 1 To Len(s)
        v = (v << 4) Or (InStr("0123456789abcdef",LCase(Mid(s,i,1)))-1)
    Next
    Return v
End Function

Public Sub InitHardware()
    Dim colors As String = "0000001d2b537e2553008751ab52365f574fc2c3c7fff1e8ff004dffa300ffec2700e43629adff83769cff77a8ffccaa"
    colors = colors & "291814111d35422136125359742f2949333ba28879f3ef7dbe1250ff6c24a8e72e00b543065ab5754665ff6e59ff9d81"
    Dim i As Integer
    For i = 0 To 15
        palette(i) = HexN(Mid(colors,1+i*6,6))
        palette(i+128) = HexN(Mid(colors,97+i*6,6))
    Next
    For i = 0 To 16383
        shadow(i) = -1
    Next
    bitmap = CreateImage(128,128)
    padKey(0) = KEY_LEFT
    padKey(1) = KEY_RIGHT
    padKey(2) = KEY_UP
    padKey(3) = KEY_DOWN
    padKey(4) = KEY_Z
    padKey(5) = KEY_X
    padKey(8) = KEY_S
    padKey(9) = KEY_F
    padKey(10) = KEY_E
    padKey(11) = KEY_D
    padKey(12) = KEY_A
    padKey(13) = KEY_Q
End Sub

Public Sub ResetPalette()
    Dim i As Integer
    For i = 0 To 15
        ram(&H5F00+i) = i
        ram(&H5F10+i) = i
    Next
    ram(&H5F00) = 16
    ram(&H5F31) = 0
    ram(&H5F32) = 0
End Sub

Public Sub ResetHardware()
    Dim i As Integer
    For i = 0 To 17151
        ram(i) = rom(i)
    Next
    For i = 17152 To 65535
        ram(i) = 0
    Next
    For i = 0 To 15
        held(i) = 0
        pressed(i) = False
    Next
    ResetPalette
    ram(&H5F22) = 128
    ram(&H5F23) = 128
    ram(&H5F25) = 6
    ram(&H5F55) = 96
    ram(&H5F56) = 32
    ram(&H5F57) = 128
    hz = 30
    frameNo = 0
    lastX = 0
    lastY = 0
    camX = 0
    camY = 0
    rseed = 7187
    cartId = ""
    wantsReset = False
    stopped = False
End Sub

Public Function ReadMem(addr As Integer, count As Integer) As Double
    Dim v As Integer, i As Integer
    For i = count-1 To 0 Step -1
        v = (v << 8) Or ram((addr+i) And 65535)
    Next
    If count = 4 Then Return v/65536.0
    Return v
End Function

Public Sub WriteMem(addr As Integer, count As Integer, v As Double)
    Dim i As Integer, b As Integer
    If v >= VNIL Then v = 0
    If count = 4 Then v *= 65536.0
    b = CInt(Int(v))
    For i = 0 To count-1
        ram((addr+i) And 65535) = b And 255
        b = b >> 8
    Next
    If addr >= &H5F25 And addr <= &H5F2B Then
        camX = CInt(ReadMem(&H5F28,2))
        camY = CInt(ReadMem(&H5F2A,2))
        If camX > 32767 Then camX -= 65536
        If camY > 32767 Then camY -= 65536
    End If
End Sub

Public Sub PollPad()
    Dim i As Integer, down As Boolean, delay As Integer = ram(&H5F5C), period As Integer = ram(&H5F5D)
    If delay = 0 Then delay = 15
    If period = 0 Then period = 4
    ram(&H5F4C) = 0
    ram(&H5F4D) = 0
    For i = 0 To 13
        down = False
        ' A tap can begin and end between game ticks. Accept both Z positions on QWERTZ.
        If padKey(i) > 0 Then down = KeyHit(padKey(i)) Or KeyDown(padKey(i))
        ' KeyHit consumes the event. Read aliases only on their own button.
        Select Case i
            Case 4
                down = down Or KeyHit(KEY_C) Or KeyDown(KEY_C) Or KeyHit(KEY_Y) Or KeyDown(KEY_Y)
            Case 5
                down = down Or KeyHit(KEY_V) Or KeyDown(KEY_V)
        End Select
        If down Then
            held(i) += 1
            ram(&H5F4C+i\8) = ram(&H5F4C+i\8) Or (1 << (i And 7))
        Else
            held(i) = 0
        End If
        pressed(i) = held(i) = 1 Or (delay <> 255 And held(i)>delay And (held(i)-delay-1) Mod period = 0)
    Next
End Sub

Public Function Texel(bank As Integer, x As Integer, y As Integer) As Integer
    If x < 0 Or x > 127 Or y < 0 Or y > 127 Then Return 0
    Return (ram(bank+y*64+(x >> 1)) >> ((x And 1)*4)) And 15
End Function

Public Sub Ink(bank As Integer, x As Integer, y As Integer, c As Integer)
    If x < 0 Or x > 127 Or y < 0 Or y > 127 Then Return
    Dim a As Integer = bank+y*64+(x >> 1)
    If (x And 1) = 0 Then
        ram(a) = (ram(a) And 240) Or (c And 15)
    Else
        ram(a) = (ram(a) And 15) Or ((c And 15) << 4)
    End If
End Sub

Public Function CellAddr(x As Integer,y As Integer) As Integer
    If x<0 Or x>=128 Or y<0 Or y>=64 Then Return -1
    If y<32 Then Return 8192+y*128+x
    Return y*128+x
End Function

Public Sub Present()
    Dim i As Integer, b As Integer, c As Integer
    For i = 0 To 16383
        b = ram(24576+(i >> 1))
        c = palette(ram(&H5F10+((b >> (4*(i And 1))) And 15)) And 143)
        If shadow(i) <> c Then
            SetPixel bitmap,i And 127,i >> 7,c
            shadow(i) = c
        End If
    Next
End Sub
