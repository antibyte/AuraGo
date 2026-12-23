' expressions.bas - compile precedence, calls, tables and lexical closures.
Import Values
Import Lex
Import Syntax

Public Sub FunctionBody(selfArg As Boolean)
    Dim skip As Integer, saved As Integer = loopExit
    loopExit = 0
    Need "("
    Emit CLOSURE, codeSize+3
    Emit JUMP
    skip = codeSize
    If selfArg Then Emit PARAMETER, Intern("self")
    If Not MatchTok(")") Then
        Do
            If MatchTok("...") Then
                Emit VARBIND
                Exit Do
            End If
            Emit PARAMETER, NameId()
            If Not MatchTok(",") Then Exit Do
        Loop
        Need ")"
    End If
    Emit ENTERFN
    parseBody()
    Need "end"
    Emit RETFN,0
    Patch skip
    loopExit = saved
End Sub

Public Function ExpressionList() As Integer
    Dim count As Integer
    Do
        Expr 1
        count += 1
        If count > 128 Then Fault "Too many values"
        If failure <> "" OrElse Not MatchTok(",") Then Exit Do
    Loop
    Return count
End Function

Sub TableExpr()
    Dim item As Integer
    Emit TABLEOPEN
    Do While failure = "" And AtToken() <> "}"
        If MatchTok("[") Then
            Expr 1
            Need "]"
            Need "="
        ElseIf tk(pos) = 1 And token(pos+1) = "=" Then
            Emit LITPUSH,VSTR+NameId()
            Need "="
        Else
            item += 1
            Emit LITPUSH,item
        End If
        Expr 1
        Emit TABLEPUT
        If Not MatchTok(",") AndAlso Not MatchTok(";") Then Exit Do
    Loop
    Need "}"
End Sub

Sub Primary()
    Dim s As String = AtToken(), k As Integer = tk(pos)
    If s = "" Then
        Fault "Incomplete expression"
        Return
    End If
    pos += 1
    Select Case s
        Case "("
            Expr 1
            Need ")"
        Case "{"
            TableExpr
        Case "function"
            FunctionBody False
        Case "..."
            Emit VARLIST
        Case "nil"
            Emit LITPUSH,VNIL
        Case "false"
            Emit LITPUSH,VFALSE
        Case "true"
            Emit LITPUSH,VTRUE
        Case "not","-","#","~","@","%","$","!"
            Expr 11
            Emit UNARYOP,Intern(s)
        Case Else
            If k >= 2 Then
                Emit LITPUSH,lit(pos-1)
            ElseIf k = 1 Then
                Emit READVAR,lit(pos-1)
            Else
                Fault "Unexpected " & s
            End If
    End Select
End Sub

Public Sub Postfix()
    Dim count As Integer
    Do While failure = ""
        If MatchTok(".") Then
            Emit LITPUSH,VSTR+NameId()
            Emit INDEXED
        ElseIf MatchTok("[") Then
            Expr 1
            Need "]"
            Emit INDEXED
        ElseIf AtToken() = "(" Or AtToken() = ":" Or tk(pos) = 3 Or AtToken() = "{" Then
            count = 0
            If MatchTok(":") Then
                Emit METHOD,VSTR+NameId()
                count = 1
            End If
            If MatchTok("(") Then
                If Not MatchTok(")") Then
                    count += ExpressionList()
                    Need ")"
                End If
            ElseIf tk(pos) = 3 Or AtToken() = "{" Then
                Primary
                count += 1
            Else
                Fault "Missing method arguments"
            End If
            Emit INVOKE,count
        Else
            Exit Do
        End If
    Loop
End Sub

Public Sub Expr(low As Integer)
    If Not GuardParse() Then Return
    Dim op As String, rank As Integer, j As Integer
    Primary
    Postfix
    Do While failure = ""
        op = AtToken()
        rank = RankOf(op)
        If rank < low Then Exit Do
        pos += 1
        If op = "and" Or op = "or" Then
            If op = "and" Then Emit SHORTAND Else Emit SHORTOR
            j = codeSize
            Expr rank+1
            Patch j
        Else
            If op = ".." Or op = "^" Then rank -= 1
            Expr rank+1
            Emit BINARYOP,Intern(op)
        End If
    Loop
    nesting -= 1
End Sub
