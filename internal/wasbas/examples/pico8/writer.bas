' writer.bas - export a portable text cart using ROM, never live cartridge RAM.
Import Hardware
Import Cartridge

Function Nibble(v As Integer) As String
    Return Mid("0123456789abcdef",1+(v And 15),1)
End Function

Function ByteCode(v As Integer) As String
    Return Nibble(v >> 4) & Nibble(v)
End Function

Function DumpRows(title As String, addr As Integer, rows As Integer, stride As Integer) As String
    Dim i As Integer, j As Integer, b As Integer, s As String, row As String
    s = title & Chr(10)
    For i = 1 To rows
        row = ""
        For j = 1 To stride
            b = rom(addr)
            addr += 1
            If title="__gfx__" Then b = (b >> 4) Or ((b And 15) << 4)
            row = row & ByteCode(b)
        Next
        s = s & row & Chr(10)
    Next
    Return s
End Function

Public Function CartText() As String
    Dim nl As String = Chr(10), i As Integer, j As Integer, addr As Integer, row As String
    Dim flags As Integer, v As Integer, wave As Integer
    Dim s As String = "pico-8 cartridge // http://www.pico-8.com" & nl & "version 42" & nl & "__lua__" & nl & sourceCode
    If Right(s,1)<>nl Then s = s & nl
    s = s & DumpRows("__gfx__",0,128,64)
    s = s & DumpRows("__gff__",12288,2,128)
    s = s & DumpRows("__map__",8192,32,128)
    s = s & "__sfx__" & nl
    For i = 0 To 63
        row = ""
        addr = 12800+i*68
        For j = 64 To 67
            row = row & ByteCode(rom(addr+j))
        Next
        For j = 0 To 31
            v = rom(addr)+256*rom(addr+1)
            wave = ((v >> 6) And 7) Or ((v >> 12) And 8)
            row = row & ByteCode(v And 63) & Nibble(wave) & Nibble((v >> 9) And 7) & Nibble((v >> 12) And 7)
            addr += 2
        Next
        s = s & row & nl
    Next
    s = s & "__music__" & nl
    For i = 0 To 63
        flags = 0
        row = ""
        For j = 0 To 3
            v = rom(12544+i*4+j)
            flags = flags Or ((v >> 7) << j)
            row = row & ByteCode(v And 127)
        Next
        s = s & ByteCode(flags) & " " & row & nl
    Next
    Return s
End Function
