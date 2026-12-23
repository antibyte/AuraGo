' compiler.bas - statement compiler. No guest text is passed to the host as code.
Import Lex
Import Values
Import Syntax
Import Expressions
Dim labels(32767) As Integer, fixups(32767) As Integer

Sub IfStmt()
    Dim lineStart As Integer, j As Integer, tail As Integer
    Do
        lineStart = lineNo(pos)
        Expr 1
        Emit JFALSE
        j = codeSize
        If Not MatchTok("then") AndAlso Not MatchTok("do") Then
            Do While failure = "" And lineNo(pos) = lineStart And Not StopWord()
                Statement
            Loop
            Patch j
            LinkJumps tail
            Return
        End If
        Block
        Emit JUMP,tail
        tail = codeSize
        Patch j
        If Not MatchTok("elseif") Or failure <> "" Then Exit Do
    Loop
    If MatchTok("else") Then Block
    Need "end"
    LinkJumps tail
End Sub

Sub LoopStmt(kind As String)
    Dim fromIP As Integer, skip As Integer, id As Integer, id2 As Integer
    Dim count As Integer, saved As Integer = loopExit
    loopExit = 0
    If kind = "for" Then
        id = NameId()
        If MatchTok("=") Then
            Expr 1
            Need ","
            Expr 1
            If MatchTok(",") Then Expr 1 Else Emit LITPUSH,1
            count = 3
        Else
            If MatchTok(",") Then id2 = NameId()
            Need "in"
            Expr 1
            count = 1
        End If
    End If
    fromIP = codeSize+1
    If kind = "repeat" Then
        Block
        Need "until"
        Expr 1
        Emit JFALSE,fromIP
    Else
        If count = 3 Then
            Emit FORTEST,id
        ElseIf count = 1 Then
            Emit EACHITEM,id*32768+id2
        Else
            Expr 1
        End If
        Emit JFALSE
        skip = codeSize
        If MatchTok("do") Then
            Block
            Need "end"
        Else
            Statement
        End If
        If count = 3 Then Emit FORINC
        Emit JUMP,fromIP
        Patch skip
    End If
    LinkJumps loopExit
    loopExit = saved
    If count > 0 Then Emit DISCARD,count
End Sub

Sub DefFunction(isLocal As Boolean)
    Dim methodArg As Boolean
    Emit READVAR,NameId()
    Do While AtToken() = "." Or AtToken() = ":"
        methodArg = MatchTok(":")
        If Not methodArg Then Need "."
        Emit LITPUSH,VSTR+NameId()
        Emit INDEXED
    Loop
    ToRef isLocal
    FunctionBody methodArg
    Emit SETLIST,257
End Sub

Sub Assignment(isLocal As Boolean)
    Dim op As String, count As Integer, rhs As Integer
    Do
        Emit READVAR,NameId()
        If Not isLocal Then Postfix
        If code(codeSize) = INVOKE Then
            Emit DISCARD,1
            Return
        End If
        ToRef isLocal
        count += 1
        If count > 128 Then Fault "Too many assignments"
        If failure <> "" OrElse Not MatchTok(",") Then Exit Do
    Loop
    op = AtToken()
    If MatchTok("=") Then
        rhs = ExpressionList()
    ElseIf Right(op,1) = "=" And count = 1 And Len(op)>1 Then
        pos += 1
        Emit DUPREAD
        Expr 1
        Emit BINARYOP,Intern(Left(op,Len(op)-1))
        rhs = 1
    ElseIf Not isLocal Then
        Fault "Missing assignment"
    End If
    Emit SETLIST,256*count+rhs
End Sub

Sub Statement()
    If Not GuardParse() Then Return
    Dim s As String = AtToken(), ln As Integer = lineNo(pos), count As Integer, id As Integer
    pos += 1
    Select Case s
        Case ";"
            count = 0
        Case "if"
            IfStmt
        Case "while","repeat","for"
            LoopStmt s
        Case "do"
            Block
            Need "end"
        Case "break"
            Emit JUMP,loopExit
            loopExit = codeSize
        Case "goto"
            id = NameId()
            Emit JUMP,fixups(id)
            fixups(id) = codeSize
        Case "::"
            id = NameId()
            labels(id) = codeSize+1
            Need "::"
        Case "?"
            Emit READVAR,Intern("print")
            Emit INVOKE,ExpressionList()
            Emit DISCARD,1
        Case "return"
            If Not StopWord() And AtToken() <> ";" And lineNo(pos) = ln Then count = ExpressionList()
            Emit RETFN,count
        Case "function"
            DefFunction False
        Case "local"
            If MatchTok("function") Then DefFunction True Else Assignment True
        Case Else
            pos -= 1
            Assignment False
    End Select
    nesting -= 1
End Sub

Sub Block()
    Do While failure = "" And Not StopWord()
        Statement
    Loop
End Sub

Public Sub CompileLua(s As String)
    Dim i As Integer, j As Integer, k As Integer
    ResetValues
    nesting = 0
    loopExit = 0
    parseBody = AddressOf Block
    ScanLua s
    Block
    If pos <= tokenCount Then Fault "Unexpected " & AtToken()
    If loopExit <> 0 Then Fault "Break outside loop"
    Emit ENDCHUNK
    For i = 1 To tokenCount
        If tk(i) = 1 Then
            j = CInt(lit(i))
            Do While fixups(j) <> 0 And failure = ""
                k = fixups(j)
                If labels(j) = 0 Then Fault "Unknown label"
                fixups(j) = CInt(imm(k))
                imm(k) = labels(j)
            Loop
            fixups(j) = 0
            labels(j) = 0
        End If
    Next
End Sub
