' inflate.bas - bounded zlib decoder for 160 x 205 RGBA cartridge covers.
Import Values
Public Dim pixels(131404) As Integer
Dim used As Integer, compressed As String, atByte As Integer, accumulator As Integer, filled As Integer
Dim lengths(339) As Integer, tally(47) As Integer, ordered(959) As Integer

Public Sub BitSource(s As String)
    compressed = s
    atByte = 1
    filled = 0
    accumulator = 0
End Sub

Public Function Bits(n As Integer) As Integer
    Do While filled<n
        If atByte>Len(compressed) Then
            Fault "Short compressed data"
            Return 0
        End If
        accumulator = accumulator Or (Asc(Mid(compressed,atByte,1)) << filled)
        atByte += 1
        filled += 8
    Loop
    Dim v As Integer = accumulator And ((1 << n)-1)
    accumulator = accumulator >> n
    filled -= n
    Return v
End Function

Sub Huff(tree As Integer, first As Integer, count As Integer)
    Dim j As Integer, w As Integer, at(15) As Integer, total As Integer, spaceLeft As Integer = 1
    For j = 0 To 15
        tally(tree*16+j) = 0
    Next
    For j = 0 To count-1
        w = lengths(first+j)
        tally(tree*16+w) += 1
    Next
    For w = 1 To 15
        at(w) = total
        total += tally(tree*16+w)
        spaceLeft = 2*spaceLeft-tally(tree*16+w)
        If spaceLeft<0 Then Fault "Invalid Huffman tree"
    Next
    For j = 0 To count-1
        w = lengths(first+j)
        If w <> 0 Then
            ordered(tree*320+at(w)) = j
            at(w) += 1
        End If
    Next
End Sub

Function Symbol(tree As Integer) As Integer
    Dim w As Integer, v As Integer, idx As Integer, n As Integer
    For w = 1 To 15
        v = 2*v+Bits(1)
        n = tally(tree*16+w)
        If v<n Then Return ordered(tree*320+idx+v)
        v -= n
        idx += n
    Next
    Fault "Invalid compressed symbol"
    Return 0
End Function

Sub DynamicTree()
    Dim nl As Integer = Bits(5)+257
    Dim nd As Integer = Bits(5)+1
    Dim nc As Integer = Bits(4)+4
    Dim i As Integer, n As Integer, c As Integer
    Dim order As String = "GHI08796A5B4C3D2E1F"
    For i = 0 To 18
        lengths(i) = 0
    Next
    For i = 1 To nc
        lengths(InStr("0123456789ABCDEFGHI",Mid(order,i,1))-1) = Bits(3)
    Next
    Huff 2,0,19
    i = 0
    Do While i < nl+nd And failure=""
        c = Symbol(2)
        n = 1
        If c=16 Then
            If i=0 Then
                Fault "Missing previous length"
                Return
            End If
            n = 3+Bits(2)
            c = lengths(i-1)
        ElseIf c=17 Then
            n = 3+Bits(3)
            c = 0
        ElseIf c=18 Then
            n = 11+Bits(7)
            c = 0
        End If
        If i+n>nl+nd Then
            Fault "Invalid repeat length"
            Return
        End If
        Do While n>0
            lengths(i) = c
            n -= 1
            i += 1
        Loop
    Loop
    Huff 0,0,nl
    Huff 1,nl,nd
End Sub

Sub StaticTree()
    Dim j As Integer
    For j = 0 To 319
        lengths(j) = 8
        If j>=144 And j<=255 Then lengths(j) = 9
        If j>=256 And j<=279 Then lengths(j) = 7
        If j>=288 Then lengths(j) = 5
    Next
    Huff 0,0,288
    Huff 1,288,32
End Sub

Sub UnpackBlock()
    Dim c As Integer, n As Integer, d As Integer, k As Integer
    Do While failure = ""
        c = Symbol(0)
        If c=256 Then Return
        If c<256 Then
            If used>=131405 Then
                Fault "Excess image data"
                Return
            End If
            pixels(used) = c
            used += 1
        Else
            If c>285 Then
                Fault "Invalid length"
                Return
            End If
            n = c-254
            If c>=265 Then
                k = (c-261)\4
                n = 3+((4+((c-261) And 3)) << k)
                If c=285 Then n = 258 Else n += Bits(k)
            End If
            c = Symbol(1)
            d = c+1
            If c>=4 Then
                k = c\2-1
                d = 1+((2+(c And 1)) << k)+Bits(k)
            End If
            If d>used Or used+n>131405 Or c>29 Then
                Fault "Invalid image reference"
                Return
            End If
            Do While n>0
                pixels(used) = pixels(used-d)
                used += 1
                n -= 1
            Loop
        End If
    Loop
End Sub

Public Sub InflatePNG(s As String)
    Dim finalBlock As Integer, mode As Integer, n As Integer, i As Integer, blocks As Integer
    If Len(s)<6 OrElse (Asc(s) And 15)<>8 Then
        Fault "Missing zlib header"
        Return
    End If
    BitSource Mid(s,3,Len(s)-6)
    used = 0
    Do While failure = "" And finalBlock=0
        blocks += 1
        If blocks>1024 Then Fault "Too many compressed blocks"
        finalBlock = Bits(1)
        mode = Bits(2)
        If mode = 0 Then
            filled = 0
            accumulator = 0
            n = Bits(16)
            If Bits(16)<>65535-n Or used+n>131405 Then Fault "Bad stored block"
            For i = 1 To n
                If failure<>"" Then Return
                pixels(used) = Bits(8)
                used += 1
            Next
        ElseIf mode = 3 Then
            Fault "Reserved deflate block"
        Else
            If mode=1 Then StaticTree Else DynamicTree
            UnpackBlock
        End If
    Loop
    If used<>131405 Then Fault "Incomplete cover image"
    Dim a As Integer = 1, b As Integer
    If failure<>"" Then Return
    For i = 0 To used-1
        a = (a+pixels(i)) Mod 65521
        b = (b+a) Mod 65521
    Next
    If Right(s,4) <> (Chr(b >> 8) & Chr(b And 255) & Chr(a >> 8) & Chr(a And 255)) Then Fault "Image checksum failed"
End Sub
