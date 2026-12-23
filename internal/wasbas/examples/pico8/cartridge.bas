' cartridge.bas - read text and binary cartridges into a staging bank.
Import Values
Import Hardware
Import Cover
Import Symbols
Public Dim sourceCode As String
Dim bank(17151) As Integer, script As String

Function HexAt(s As String, j As Integer, n As Integer) As Integer
    Dim v As Integer = HexN(Mid(s,j,n))
    If v<0 Then Fault "Invalid hexadecimal data"
    Return v
End Function

Sub SectionRow(kind As String, row As Integer, s As String)
    Dim i As Integer, addr As Integer, v As Integer, wave As Integer, flags As Integer
    Select Case kind
        Case "__gfx__","__map__","__gff__"
            addr = 64*row
            If kind="__map__" Then addr = CellAddr(0,row)
            If kind="__gff__" Then addr = 12288+128*row
            If (kind="__gfx__" And (row>=128 Or Len(s)>128)) Or addr<0 Or addr>=12544 Or Len(s)>256 Or Len(s) Mod 2<>0 Then
                Fault "Invalid " & kind & " row"
                Return
            End If
            For i = 1 To Len(s) Step 2
                v = HexAt(s,i,2)
                If kind="__gfx__" Then v = ((v And 15) << 4) Or (v >> 4)
                bank(addr) = v
                addr += 1
            Next
        Case "__music__"
            s = Replace(s," ","")
            If row>=64 Or Len(s)<>10 Then
                Fault "Invalid song pattern"
                Return
            End If
            flags = HexAt(s,1,2)
            For i = 0 To 3
                bank(12544+4*row+i) = HexAt(s,3+2*i,2) Or (((flags >> i) And 1) << 7)
            Next
        Case "__sfx__"
            If row>=64 Or Len(s)<>168 Then
                Fault "Invalid sound effect"
                Return
            End If
            addr = 12800+row*68
            For i = 0 To 3
                bank(addr+64+i) = HexAt(s,1+i*2,2)
            Next
            For i = 9 To 168 Step 5
                wave = HexAt(s,i+2,1)
                v = (HexAt(s,i,2) And 63) Or ((wave And 7) << 6) Or ((wave And 8) << 12)
                v = v Or ((HexAt(s,i+3,1) And 7) << 9) Or ((HexAt(s,i+4,1) And 7) << 12)
                bank(addr) = v And 255
                bank(addr+1) = v >> 8
                addr += 2
            Next
    End Select
End Sub

Sub ReadText(s As String)
    Dim first As Integer = 1, eol As Integer, row As Integer, kind As String, part As String
    Dim startCode As Integer, endCode As Integer
    s = Replace(s,Chr(13),"") & Chr(10)
    Do While first<=Len(s) And failure=""
        eol = InStr(first,s,Chr(10))
        If eol=0 Then Exit Do
        part = Trim(Mid(s,first,eol-first))
        If Left(part,2)="__" And Right(part,2)="__" And Len(part)>=6 Then
            If kind="__lua__" Then endCode = first
            kind = part
            row = 0
            If kind="__lua__" Then startCode = eol+1
        ElseIf part<>"" And kind<>"__lua__" Then
            SectionRow kind,row,part
            row += 1
        End If
        first = eol+1
    Loop
    If endCode=0 Then endCode = Len(s)+1
    If startCode>0 And endCode>startCode Then script = Mid(s,startCode,endCode-startCode)
End Sub

Public Function ReadCartridge(title As String, content As String) As Boolean
    Dim i As Integer
    failure = ""
    sourceLine = 0
    script = ""
    title = LCase(title)
    If Len(content)>524288 Then
        Fault "Cartridges are limited to 512 KiB"
        Return False
    End If
    For i = 0 To 17151
        bank(i) = 0
        If i>=12544 And i<12800 Then bank(i) = 64+(i And 3)
    Next
    If Right(title,4)=".png" Or Left(content,4)=Chr(137)&"PNG" Then
        content = ReadCover(content)
        If failure<>"" Then Return False
        title = ".rom"
    End If
    If Right(title,4)=".rom" Then
        If Len(content)<32768 Or Len(content)>32800 Then
            Fault "Expected a 32 KiB ROM"
            Return False
        End If
        For i = 0 To 17151
            bank(i) = Asc(Mid(content,i+1,1))
        Next
        script = PadSymbols(ReadCode(Mid(content,17153,15616)),True)
    ElseIf Right(title,4)=".lua" Then
        script = content
    Else
        ReadText content
    End If
    If Right(title,4)<>".rom" Then script = UtfSource(script)
    If Trim(script)="" Or Len(script)>65535 Then Fault "Expected 1 to 65535 characters of Lua"
    If failure<>"" Then Return False
    For i = 0 To 17151
        rom(i) = bank(i)
    Next
    sourceCode = script
    Return True
End Function
