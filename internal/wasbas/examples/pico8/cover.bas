' cover.bas - extract a ROM from the two low bits of each RGBA channel.
Import Values
Import Inflate

Function BE(s As String, i As Integer, n As Integer) As Integer
    Dim j As Integer, r As Integer
    For j = 0 To n-1
        r = 256*r+Asc(Mid(s,i+j,1))
    Next
    Return r
End Function

Function Paeth(a As Integer,b As Integer,c As Integer) As Integer
    Dim x As Integer = Abs(b-c), y As Integer = Abs(a-c), z As Integer = Abs(a+b-c-c)
    If x<=y And x<=z Then Return a
    If y<=z Then Return b
    Return c
End Function

Public Function ReadCover(s As String) As String
    Dim i As Integer = 9, n As Integer, kind As String, buf As String, count As Integer
    Dim a As Integer, b As Integer, c As Integer, fx As Integer, j As Integer, y As Integer
    Dim row As String, raw As String, done As Boolean
    If Len(s)<45 Or Left(s,8)<>Chr(137)&"PNG"&Chr(13)&Chr(10)&Chr(26)&Chr(10) Then
        Fault "Invalid PNG signature"
        Return ""
    End If
    Do While i+11<=Len(s) And count<1024
        n = BE(s,i,4)
        kind = Mid(s,i+4,4)
        count += 1
        If n<0 Or n>Len(s)-i-11 Then Exit Do
        If count=1 Then
            If kind<>"IHDR" Or n<>13 Or BE(s,17,4)<>160 Or BE(s,21,4)<>205 Or BE(s,25,2)<>2054 Or BE(s,27,3)<>0 Then
                Fault "Expected a 160 x 205 RGBA cover"
                Return ""
            End If
        ElseIf kind="IDAT" Then
            buf = buf & Mid(s,i+8,n)
        ElseIf kind="IEND" Then
            done = True
            Exit Do
        End If
        i += n+12
    Loop
    If Not done Then
        Fault "Truncated PNG"
        Return ""
    End If
    InflatePNG buf
    If failure<>"" Then Return ""
    i = 0
    For y = 0 To 204
        fx = pixels(i)
        If fx>4 Then
            Fault "Bad PNG filter"
            Return ""
        End If
        row = ""
        i += 1
        For j = 0 To 639
            If fx<>0 Then
                a = 0
                c = 0
                If y>0 Then b = pixels(i-641)
                If j>=4 Then
                    a = pixels(i-4)
                    If y>0 Then c = pixels(i-645)
                End If
                Select Case fx
                    Case 2
                        a = b
                    Case 3
                        a = (a+b) >> 1
                    Case 4
                        a = Paeth(a,b,c)
                End Select
                pixels(i) = (pixels(i)+a) And 255
            End If
            If (j And 3)=3 Then
                row = row & Chr(64*(pixels(i) And 3)+16*(pixels(i-3) And 3)+4*(pixels(i-2) And 3)+(pixels(i-1) And 3))
            End If
            i += 1
        Next
        raw = raw & row
    Next
    Return raw
End Function

Dim decoded(65535) As Integer, size As Integer, want As Integer

Sub EmitByte(b As Integer)
    If size>=want Then
        Fault "Excess code"
        Return
    End If
    decoded(size) = b
    size += 1
End Sub

Sub CopyBack(d As Integer,n As Integer)
    If d<1 Or d>size Or size+n>want Then
        Fault "Bad code reference"
        Return
    End If
    Do While n>0
        EmitByte decoded(size-d)
        n -= 1
    Loop
End Sub

Sub UnpackPXA(s As String)
    Dim mtf(255) As Integer, j As Integer, b As Integer, n As Integer, w As Integer, d As Integer
    For j = 0 To 255
        mtf(j) = j
    Next
    BitSource s
    Do While size<want And failure=""
        If Bits(1)=1 Then
            w = 0
            Do While Bits(1)=1
                w += 1
                If w>4 Then
                    Fault "Invalid PXA index"
                    Return
                End If
            Loop
            j = Bits(4+w)+16*((1 << w)-1)
            If j>255 Then
                Fault "PXA symbol out of range"
                Return
            End If
            b = mtf(j)
            EmitByte b
            Do While j>0
                mtf(j) = mtf(j-1)
                j -= 1
            Loop
            mtf(0) = b
        Else
            w = 15
            If Bits(1)=1 Then
                w = 10
                If Bits(1)=1 Then w = 5
            End If
            d = Bits(w)+1
            If w=10 And d=1 Then
                Do While failure=""
                    b = Bits(8)
                    If b=0 Then Exit Do
                    EmitByte b
                Loop
            Else
                n = 3
                Do
                    b = Bits(3)
                    n += b
                Loop While b=7 And failure=""
                CopyBack d,n
            End If
        End If
    Loop
End Sub

Sub UnpackLegacy(s As String)
    Dim chars As String = Chr(10) & " 0123456789abcdefghijklmnopqrstuvwxyz!#%(){}[]<>+=/*:;.,~_"
    Dim c As Integer, b As Integer, i As Integer = 9
    Do While i<=Len(s) And size<want And failure=""
        c = BE(s,i,1)
        i += 1
        If c>0 And c<=59 Then
            EmitByte Asc(Mid(chars,c,1))
        Else
            If i>Len(s) Then Exit Do
            b = BE(s,i,1)
            i += 1
            If c=0 Then
                If b=0 Then Exit Do
                EmitByte b
            Else
                CopyBack 0+(c-60)*16+(b And 15),2+(b >> 4)
            End If
        End If
    Loop
End Sub

Public Function ReadCode(s As String) As String
    Dim result As String, part As String, n As Integer, j As Integer
    want = BE(s,5,2)
    size = 0
    If Left(s,4)=Chr(0)&"pxa" Then
        n = BE(s,7,2)
        If n<8 Or n>Len(s) Then
            Fault "Invalid PXA size"
            Return ""
        End If
        UnpackPXA Mid(s,9,n-8)
    ElseIf Left(s,4)=":c:"&Chr(0) Then
        UnpackLegacy s
    Else
        n = InStr(s,Chr(0))
        If n=0 Then Return s
        Return Left(s,n-1)
    End If
    If size<>want Then Fault "Incomplete compressed code"
    For j = 0 To size-1
        part = part & Chr(decoded(j))
        If Len(part)=128 Then
            result = result & part
            part = ""
        End If
    Next
    Return result & part
End Function
