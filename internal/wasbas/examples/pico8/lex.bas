' lex.bas - scanner for PICO Lua. Keep line numbers for diagnostics and shorthand.
Import Values
Import Symbols
Public Dim token(20003) As String, tk(20003) As Integer, lit(20003) As Double
Public Dim lineNo(20003) As Integer, pos As Integer, tokenCount As Integer
Dim programText As String, p As Integer

Function Ch(Optional delta As Integer = 0) As String
    Return Mid(programText,p+delta,1)
End Function

Function Letter(c As String) As Boolean
    If c = "" Then Return False
    Dim b As Integer = Asc(c)
    Return (b>=65 And b<=90) Or (b>=97 And b<=122) Or b=95 Or b>=128
End Function

Function Digit(c As String) As Boolean
    Return c >= "0" And c <= "9"
End Function

Sub ScanNumber()
    Dim base As Integer = 10, d As Integer, startAt As Integer = p
    Dim v As Double, divisor As Double = 1, fraction As Boolean
    If Ch() = "0" Then
        If LCase(Ch(1)) = "x" Then base = 16
        If LCase(Ch(1)) = "b" Then base = 2
        If base <> 10 Then p += 2
    End If
    Do
        If Ch() = "." And Ch(1) <> "." And Not fraction Then
            fraction = True
        Else
            d = InStr("0123456789abcdef",LCase(Ch()))-1
            If d < 0 Or d >= base Then Exit Do
            If fraction Then
                divisor *= base
                v += d/divisor
            Else
                v = v*base+d
                If v >= 65536 Then v -= 65536*Int(v/65536)
            End If
        End If
        p += 1
    Loop
    If base = 10 And LCase(Ch()) = "e" Then
        p += 1
        If Ch() = "-" Or Ch() = "+" Then p += 1
        Do While Digit(Ch())
            p += 1
        Loop
        v = Val(Mid(programText,startAt,p-startAt))
    End If
    tk(tokenCount) = 2
    lit(tokenCount) = Fixed(v)
    token(tokenCount) = "(number)"
End Sub

Sub ScanString(q As String)
    Dim s As String, c As String, b As Integer, j As Integer
    p += Len(q)
    Do While p <= Len(programText)
        If Mid(programText,p,Len(q)) = q Then
            p += Len(q)
            tk(tokenCount) = 3
            token(tokenCount) = "(string)"
            lit(tokenCount) = TextVal(s)
            Return
        End If
        c = Ch()
        p += 1
        If c = Chr(10) Then sourceLine += 1
        If c = "\" And Len(q) = 1 Then
            c = Ch()
            p += 1
            Select Case c
                Case "n"
                    c = Chr(10)
                Case "r"
                    c = Chr(13)
                Case "t"
                    c = Chr(9)
                Case "0" To "9"
                    b = Asc(c)-48
                    For j = 1 To 2
                        If Not Digit(Ch()) Then Exit For
                        b = b*10+Asc(Ch())-48
                        p += 1
                    Next
                    c = Chr(b And 255)
            End Select
        End If
        s = s & c
        If Len(s) > 8192 Then Exit Do
    Loop
    Fault "Invalid or oversized string"
End Sub

Public Sub ScanLua(s As String)
    Dim c As String, pair As String, j As Integer, k As Integer
    s = PadSymbols(s,False)
    programText = s & Chr(10)
    p = 1
    tokenCount = 0
    sourceLine = 1
    Do While p <= Len(s) And failure = ""
        c = Ch()
        pair = c & Ch(1)
        If c = Chr(10) Then
            sourceLine += 1
            p += 1
        ElseIf Asc(c) <= 32 Then
            p += 1
        ElseIf pair = "--" Or pair = "//" Then
            p += 2
            If Mid(programText,p,2) = "[[" Then
                p += 2
                Do While p <= Len(s) And Mid(programText,p,2) <> "]]"
                    If Ch() = Chr(10) Then sourceLine += 1
                    p += 1
                Loop
                p += 2
            Else
                Do While p <= Len(s) And Ch() <> Chr(10)
                    p += 1
                Loop
            End If
        Else
            tokenCount += 1
            If tokenCount > 20000 Then
                Fault "Too many tokens"
                Exit Do
            End If
            tk(tokenCount) = 0
            lineNo(tokenCount) = sourceLine
            If GlyphKey(c)>=0 Then
                tk(tokenCount) = 2
                lit(tokenCount) = GlyphKey(c)
                token(tokenCount) = "(button)"
                p += 1
            ElseIf Letter(c) Then
                j = p
                p += 1
                Do While Letter(Ch()) Or Digit(Ch())
                    p += 1
                Loop
                token(tokenCount) = Mid(programText,j,p-j)
                tk(tokenCount) = 1
                lit(tokenCount) = Intern(token(tokenCount))
            ElseIf Digit(c) Or (c = "." And Digit(Ch(1))) Then
                ScanNumber
            ElseIf c = Chr(34) Or c = "'" Then
                ScanString c
            ElseIf pair = "[[" Then
                ScanString "]]"
            Else
                k = 1
                Select Case pair
                    Case "==","!=","~=","<=",">=","..","+=","-=","*=","/=","%=","\=","^^","<<",">>","::","|=","&=","^="
                        k = 2
                End Select
                If k = 2 And (pair = ".." Or pair = "<<" Or pair = ">>" Or pair = "^^") Then
                    If Ch(2) = "=" Or (pair = ".." And Ch(2) = ".") Or (pair = ">>" And Ch(2) = ">") Then k = 3
                End If
                token(tokenCount) = Mid(programText,p,k)
                p += k
            End If
        End If
    Loop
    For j = tokenCount+1 To tokenCount+2
        token(j) = ""
        lineNo(j) = sourceLine
        tk(j) = 0
    Next
    pos = 1
End Sub
