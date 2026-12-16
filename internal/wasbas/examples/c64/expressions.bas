' expressions.bas - integer expressions for the built-in BASIC subset.
Import Board

Public Dim variables(25) As Integer, badExpr As Boolean
Dim expression As String, cursor As Integer

Public Function HexText(n As Integer, digits As Integer) As String
    Dim s As String, i As Integer
    For i = 1 To digits
        s = Mid("0123456789ABCDEF", 1 + (n And 15), 1) & s
        n = n \ 16
    Next
    Return s
End Function

Function Token() As String
    Do While Mid(expression, cursor, 1) = " "
        cursor += 1
    Loop
    Return Mid(expression, cursor, 1)
End Function

Function Factor() As Integer
    Dim s As String = Token()
    Dim n As Integer, radix As Integer = 10, digit As Integer
    Dim peekMem As Boolean = Mid(expression,cursor,5) = "PEEK("
    If s = "" Then
        badExpr = True
        Return 0
    End If
    If s = "(" Or peekMem Then
        cursor += 1
        If peekMem Then cursor += 4
        n = SumTerms()
        If Token() <> ")" Then badExpr = True
        cursor += 1
        If peekMem Then n = Rd(n)
        Return n
    End If
    If s = "-" Then
        cursor += 1
        Return -Factor()
    End If
    If s >= "A" And s <= "Z" Then
        cursor += 1
        Return variables(Asc(s) - 65)
    End If
    If s = "$" Then
        radix = 16
        cursor += 1
    End If
    Dim first As Integer = cursor
    Do While cursor <= Len(expression)
        digit = HexDigit(Mid(expression,cursor,1))
        If digit < 0 Or digit >= radix Then Exit Do
        n = (n * radix + digit) And 65535
        cursor += 1
    Loop
    If cursor = first Then badExpr = True
    Return n
End Function

Function Product() As Integer
    Dim n As Integer = Factor()
    Dim op As String, v As Integer
    Do
        op = Token()
        If op <> "*" And op <> "/" Then Exit Do
        cursor += 1
        v = Factor()
        If op = "*" Then
            n = (n * v) And 65535
        ElseIf v = 0 Then
            badExpr = True
            Return 0
        Else
            n = n \ v
        End If
    Loop
    Return n
End Function

Function SumTerms() As Integer
    Dim n As Integer = Product()
    Dim op As String, v As Integer
    Do
        op = Token()
        If op <> "+" And op <> "-" Then Exit Do
        cursor += 1
        v = Product()
        If op = "+" Then n += v Else n -= v
    Loop
    Return n
End Function

Public Function EvalInt(s As String) As Integer
    expression = s
    cursor = 1
    Dim n As Integer = SumTerms()
    If Token() <> "" Then badExpr = True
    Return n
End Function
