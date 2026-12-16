' mini.bas - a small immediate and line-numbered BASIC for the ROM-free monitor.
' A..Z are integer variables. Machine programs run independently on the 6510.
Import Board
Import Machine
Import Terminal
Import Expressions
Import Flight

Dim number(127) As Integer, body(127) As String
Dim countLines As Integer, nextLine As Integer
Public Dim runningBasic As Boolean

Public Sub NewProgram()
    Dim i As Integer
    For i = 0 To 25
        variables(i) = 0
    Next
    countLines = 0
    runningBasic = False
End Sub

Function FindLine(n As Integer) As Integer
    Dim i As Integer
    For i = 0 To countLines - 1
        If number(i) >= n Then Return i
    Next
    Return countLines
End Function

Sub StoreLine(n As Integer, s As String)
    Dim idx As Integer = FindLine(n)
    Dim i As Integer
    If idx < countLines AndAlso number(idx) = n Then
        If s <> "" Then
            body(idx) = s
            Return
        End If
        For i = idx To countLines - 2
            number(i) = number(i + 1)
            body(i) = body(i + 1)
        Next
        countLines -= 1
        Return
    End If
    If s = "" Then Return
    If countLines = 128 Then
        Say "?OUT OF MEMORY"
        Return
    End If
    For i = countLines To idx + 1 Step -1
        number(i) = number(i - 1)
        body(i) = body(i - 1)
    Next
    number(idx) = n
    body(idx) = s
    countLines += 1
End Sub

Sub JumpTo(n As Integer)
    nextLine = FindLine(n)
    If nextLine = countLines OrElse number(nextLine) <> n Then
        badExpr = True
        Return
    End If
    runningBasic = True
End Sub

Sub MemoryCmd(s As String, dump As Boolean)
    Dim addr As Integer, dataHex As String, i As Integer
    If Len(s) < 4 Then
        badExpr = True
        Return
    End If
    For i = 1 To 4
        If HexDigit(Mid(s,i,1)) < 0 Then
            badExpr = True
            Return
        End If
    Next
    addr = EvalInt("$" & Left(s,4))
    If dump Then
        PutText HexText(addr,4)
        For i = 0 To 7
            PutText " " & HexText(Rd(addr+i),2)
        Next
        NewRow
    Else
        dataHex = Replace(Trim(Mid(s,5)), " ", "")
        If Len(dataHex) = 0 Or (Len(dataHex) And 1) <> 0 Or addr + Len(dataHex) \ 2 > 65536 Then badExpr = True
        For i = 1 To Len(dataHex)
            If HexDigit(Mid(dataHex,i,1)) < 0 Then badExpr = True
        Next
        If Not badExpr Then HexBytes ram, addr, dataHex
    End If
End Sub

Sub PrintItem(s As String)
    Dim v As Integer
    If s = "" Then Return
    If Left(s,1) = Chr(34) And Right(s,1) = Chr(34) And Len(s) >= 2 Then
        PutText Mid(s,2,Len(s)-2)
    ElseIf Left(s,5) = "CHR$(" And Right(s,1) = ")" Then
        v = EvalInt(Mid(s,6,Len(s)-6))
        If Not badExpr Then PutChar v And 255
    Else
        v = EvalInt(s)
        If Not badExpr Then PutText Trim(Str(v))
    End If
End Sub

Sub PrintCmd(s As String)
    Dim i As Integer, first As Integer = 1, quoted As Boolean
    For i = 1 To Len(s)
        If Mid(s,i,1) = Chr(34) Then quoted = Not quoted
        If Mid(s,i,1) = ";" And Not quoted Then
            PrintItem Trim(Mid(s,first,i-first))
            first = i + 1
        End If
    Next
    PrintItem Trim(Mid(s,first))
    If Right(s,1) <> ";" Then NewRow
End Sub

Sub Conditional(s As String)
    Dim cut As Integer = InStr(s,"THEN")
    Dim i As Integer, op As String, a As Integer, b As Integer
    If cut = 0 Then
        badExpr = True
        Return
    End If
    For i = 1 To cut - 1
        op = Mid(s,i,1)
        If op = "=" Or op = "<" Or op = ">" Then
            a = EvalInt(Left(s,i-1))
            b = EvalInt(Mid(s,i+1,cut-i-1))
            If badExpr Then Return
            If (op = "=" And a = b) Or (op = "<" And a < b) Or (op = ">" And a > b) Then JumpTo EvalInt(Mid(s,cut+4))
            Return
        End If
    Next
    badExpr = True
End Sub

Sub Statement(s As String)
    Dim i As Integer, addr As Integer, v As Integer, idx As Integer
    If Left(s,3) = "LET" Then s = Trim(Mid(s,4))
    If Left(s,5) = "PRINT" Then
        PrintCmd Trim(Mid(s,6))
    ElseIf Left(s,1) = "?" Then
        PrintCmd Trim(Mid(s,2))
    ElseIf Left(s,4) = "POKE" Then
        i = InStr(s,",")
        If i < 6 Then
            badExpr = True
            Return
        End If
        addr = EvalInt(Mid(s,5,i-5))
        v = EvalInt(Mid(s,i+1))
        If Not badExpr Then Wr addr, v
    ElseIf Left(s,3) = "SYS" Then
        addr = EvalInt(Mid(s,4))
        If Not badExpr Then StartCode addr
    ElseIf Left(s,4) = "GOTO" Then
        JumpTo EvalInt(Mid(s,5))
    ElseIf Left(s,2) = "IF" Then
        Conditional Mid(s,3)
    ElseIf Left(s,2) = "M " Or Left(s,2) = "D " Then
        MemoryCmd Trim(Mid(s,3)), Left(s,1) = "D"
    ElseIf Left(s,3) = "REM" Or s = "" Then
        Return
    ElseIf s = "LIST" Then
        For i = 0 To countLines - 1
            Say Trim(Str(number(i))) & " " & body(i)
        Next
    ElseIf s = "RUN" Then
        For i = 0 To 25
            variables(i) = 0
        Next
        runningBasic = True
        nextLine = 0
    ElseIf s = "NEW" Then
        NewProgram
    ElseIf s = "END" Or s = "STOP" Then
        runningBasic = False
    ElseIf s = "DEMO" Then
        LaunchFlight
    ElseIf s = "CLS" Then
        ClearPage
    ElseIf InStr(s,"=") > 0 Then
        i = InStr(s,"=")
        idx = Asc(Left(s,1)) - 65
        If idx < 0 Or idx > 25 Or Len(Trim(Left(s,i-1))) <> 1 Then
            badExpr = True
            Return
        End If
        v = EvalInt(Mid(s,i+1))
        If Not badExpr Then variables(idx) = v
    Else
        badExpr = True
    End If
End Sub

Sub ExecLine(s As String)
    badExpr = False
    Statement s
    If badExpr Then
        Say "?SYNTAX ERROR"
        runningBasic = False
    End If
    If Not runningBasic And activeCpu = 0 Then ReadyPrompt
End Sub

Public Sub RunLines()
    Dim i As Integer, s As String
    For i = 1 To 4
        If Not runningBasic Or activeCpu <> 0 Then Return
        If nextLine >= countLines Then
            runningBasic = False
            ReadyPrompt
            Return
        End If
        s = body(nextLine)
        nextLine += 1
        ExecLine s
    Next
End Sub

Public Sub EditorKey(v As Integer)
    Dim i As Integer, s As String, c As String
    If v = 13 Then
        s = Trim(typed)
        typed = ""
        NewRow
        If s = "" Then Return
        i = 1
        Do While i <= Len(s)
            c = Mid(s,i,1)
            If c < "0" Or c > "9" Then Exit Do
            i += 1
        Loop
        If i > 1 Then
            StoreLine CInt(Val(Left(s,Min(i-1,5)))), Trim(Mid(s,i))
        ElseIf s = "HELP" Then
            HelpPage
        Else
            ExecLine s
        End If
    ElseIf v = 8 And Len(typed) > 0 And caret > 0 Then
        typed = Left(typed,Len(typed)-1)
        caret -= 1
        ram(1024 + caret) = 32
    ElseIf v >= 32 And v <= 95 And Len(typed) < 78 Then
        typed &= Chr(v)
        PutChar v
    End If
End Sub
