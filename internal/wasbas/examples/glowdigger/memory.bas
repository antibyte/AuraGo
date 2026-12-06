' memory.bas - the 64K memory, the keyboard matrix rows, the border colour and the I/O ports
Import Beeper

Public Const FRAMET = 69888

Public Dim mem(65535) As Integer
Public Dim keyrow(7) As Integer
Public Dim border As Integer
Public Dim tcnt As Integer
Public Dim joy As Integer

' Rd reads one byte; the address wraps at 64K.
Public Function Rd(a As Integer) As Integer
    Return mem(a And 65535)
End Function

' Wr writes one byte; the ROM (below 4000h) ignores writes.
Public Sub Wr(a As Integer, v As Integer)
    Dim ad As Integer = a And 65535
    If ad >= 16384 Then mem(ad) = v And 255
End Sub

' Rd16 reads a little-endian word.
Public Function Rd16(a As Integer) As Integer
    Return mem(a And 65535) + mem((a + 1) And 65535) * 256
End Function

' Wr16 writes a little-endian word.
Public Sub Wr16(a As Integer, v As Integer)
    Wr a, v
    Wr a + 1, v \ 256
End Sub

' KeysClear releases every key of the matrix.
Public Sub KeysClear()
    Dim i As Integer
    For i = 0 To 7
        keyrow(i) = 255
    Next
End Sub

' PortIn reads a port: low byte 1Fh is the Kempston joystick (joy), even ports the keyboard, others FFh.
Public Function PortIn(p As Integer) As Integer
    Dim r As Integer = 255
    Dim row As Integer
    Dim sel As Integer = (p \ 256) And 255
    If (p And 255) = 31 Then Return joy
    If (p And 1) <> 0 Then Return 255
    Dim m As Integer = 1
    For row = 0 To 7
        If (sel And m) = 0 Then r = r And keyrow(row)
        m = m * 2
    Next
    Return (r And 31) Or 224
End Function

' PortOut writes a port: port FE sets the border colour and drives the speaker.
Public Sub PortOut(p As Integer, v As Integer)
    If (p And 1) = 0 Then
        border = v And 7
        BeeperOut v, tcnt
    End If
End Sub
