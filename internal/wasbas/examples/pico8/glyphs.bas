' glyphs.bas - original 3 by 5 type. Octal digits describe the rows.
Import Raster
Import Values
Import Hardware
Dim glyph(255) As Integer

Sub Letters(chars As String, rows As String)
    Dim i As Integer, j As Integer, v As Integer
    For i = 1 To Len(chars)
        v = 0
        For j = 0 To 4
            v = v*8+CInt(Val(Mid(rows,(i-1)*6+j+1,1)))
        Next
        glyph(Asc(Mid(chars,i,1))) = v
    Next
End Sub

Public Sub InitFont()
    Letters Chr(139) & Chr(145) & Chr(148) & Chr(131),"24742 21712 27222 22272"
    Letters Chr(142) & Chr(151) & Chr(135),"25552 55255 57720"
    Letters "ABCDEFGHIJKLM","25755 65656 34443 65556 74647 74644 34553 55755 72227 11152 55655 44447 57755"
    Letters "NOPQRSTUVWXYZ","57775 25552 65644 25573 65655 34216 72222 55557 55552 55775 55255 55222 71247"
    Letters "0123456789","75557 26227 71247 71217 55711 74617 74757 71122 75757 75717"
    Letters ".,:;!?+-=*/\","00002 00024 02020 02024 22202 71202 02720 00700 07070 05250 11244 44211"
    Letters "<>()[]{}#_","12421 42124 24442 21112 64446 31113 32423 62126 57575 00007"
    Letters "%@&'$^|~" & Chr(34),"51245 25743 26253 22000 37276 25000 22222 03560 55000"
End Sub

Public Function PixelText(s As String,x As Integer,y As Integer,c As Integer) As Integer
    Dim i As Integer,j As Integer,k As Integer,base As Integer = x
    Dim b As Integer, bits As Integer
    For i = 1 To Len(s)
        b = Asc(Mid(s,i,1)) And 255
        If b = 10 Then
            x = base
            y += 6
        ElseIf b = 12 And i < Len(s) Then
            i += 1
            c = HexN(Mid(s,i,1))
        Else
            If b >= 97 And b <= 122 Then b -= 32
            bits = glyph(b)
            For j = 0 To 4
                For k = 0 To 2
                    If (bits And (16384 >> (j*3+k))) <> 0 Then Plot x+k,y+j,c
                Next
            Next
            x += 4
        End If
        budget -= 4
        If budget < 0 Then Exit For
    Next
    ram(&H5F26) = base And 255
    ram(&H5F27) = (y+6) And 255
    Return x
End Function
