' syntax.bas - instructions and parser primitives shared by the compiler and VM.
Import Values
Import Lex

Public Const LITPUSH = 1
Public Const READVAR = 2
Public Const REFVAR = 3
Public Const REFLOCAL = 4
Public Const INDEXED = 5
Public Const METHOD = 6
Public Const SETLIST = 7
Public Const DUPREAD = 8
Public Const TABLEOPEN = 9
Public Const TABLEPUT = 10
Public Const VARBIND = 11
Public Const VARLIST = 28
Public Const INVOKE = 12
Public Const CLOSURE = 13
Public Const PARAMETER = 14
Public Const ENTERFN = 15
Public Const RETFN = 16
Public Const JUMP = 17
Public Const JFALSE = 18
Public Const SHORTAND = 19
Public Const SHORTOR = 20
Public Const DISCARD = 21
Public Const FORTEST = 22
Public Const FORINC = 23
Public Const EACHITEM = 24
Public Const BINARYOP = 25
Public Const UNARYOP = 26
Public Const ENDCHUNK = 27
Public Dim nesting As Integer, loopExit As Integer
Public Dim parseBody As Sub()

Public Function AtToken() As String
    Return token(pos)
End Function

Public Function MatchTok(s As String) As Boolean
    If token(pos) <> s Then Return False
    pos += 1
    Return True
End Function

Public Sub Need(s As String)
    If Not MatchTok(s) Then Fault "Expected " & s & ", found " & AtToken()
End Sub

Public Function NameId() As Integer
    If tk(pos) <> 1 Then
        Fault "Expected a name"
        Return 0
    End If
    pos += 1
    Return CInt(lit(pos-1))
End Function

Public Sub Emit(op As Integer, Optional value As Double = 0)
    If codeSize >= 48990 Then
        Fault "Cartridge code too large"
        Return
    End If
    If failure <> "" Then Return
    codeSize += 1
    code(codeSize) = op
    imm(codeSize) = value
    srcLn(codeSize) = lineNo(Max(1,pos-1))
End Sub

Public Sub Patch(j As Integer)
    imm(j) = codeSize+1
End Sub

Public Sub LinkJumps(j As Integer)
    Dim following As Integer
    Do While j > 0 And failure = ""
        following = CInt(imm(j))
        Patch j
        j = following
    Loop
End Sub

Public Function RankOf(s As String) As Integer
    Select Case s
        Case "or"
            Return 1
        Case "and"
            Return 2
        Case "==","!=","~=","<",">","<=",">="
            Return 3
        Case "|"
            Return 4
        Case "^^"
            Return 5
        Case "&"
            Return 6
        Case "<<",">>",">>>"
            Return 7
        Case ".."
            Return 8
        Case "+","-"
            Return 9
        Case "*","/","%","\"
            Return 10
        Case "^"
            Return 12
    End Select
    Return 0
End Function

Public Sub ToRef(isLocal As Boolean)
    If failure<>"" Or codeSize<1 Then Return
    Select Case code(codeSize)
        Case READVAR
            code(codeSize) = REFVAR
            If isLocal Then code(codeSize) = REFLOCAL
        Case INDEXED
            codeSize -= 1
        Case Else
            Fault "Expected variable or table field"
    End Select
End Sub

Public Function StopWord() As Boolean
    Select Case AtToken()
        Case "","end","else","elseif","until"
            Return True
    End Select
    Return False
End Function

Public Function GuardParse() As Boolean
    sourceLine = lineNo(pos)
    If nesting >= 52 Then Fault "Expression too deep"
    If failure <> "" Then Return False
    nesting += 1
    Return True
End Function
