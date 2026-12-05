' Calculator
' ----------------------------------------------------------------------------
' Shows: string parsing with Mid, a recursive-descent parser, functions that
' call each other recursively, Select Case on strings, Line Input, and error
' messages instead of crashes.
'
' Type an expression and the calculator prints its value. The grammar has
' one function per precedence level, from the loosest to the tightest:
'   expression = term { (+ | -) term }
'   term       = unary { (* | /) unary }
'   unary      = (- | +) unary | power
'   power      = atom [ ^ unary ]
'   atom       = number | name | name ( expression ) | ( expression )
' So -2 ^ 2 is -4, and 2 ^ 3 ^ 2 is 2 ^ 9. Every function reads characters
' through Peek, which skips spaces. The first error is kept in problem; the
' loops then stop and the error is printed instead of a value.

Const MAXVARS = 40

Dim src As String
Dim pos As Integer
Dim problem As String
Dim varName(1 To MAXVARS) As String
Dim varValue(1 To MAXVARS) As Double
Dim varCount As Integer = 0

' Fail records the first error; later ones would only be follow-up errors.
Sub Fail(message As String)
    If problem = "" Then problem = message
End Sub

' Peek skips spaces and returns the next character, or "" at the end.
Function Peek() As String
    Do While Mid(src, pos, 1) = " "
        pos += 1
    Loop
    Return Mid(src, pos, 1)
End Function

Function IsDigit(c As String) As Boolean
    Return c <> "" AndAlso c >= "0" AndAlso c <= "9"
End Function

Function IsLetter(c As String) As Boolean
    Return c <> "" AndAlso LCase(c) >= "a" AndAlso LCase(c) <= "z"
End Function

' ReadNumber reads digits with an optional decimal point.
Function ReadNumber() As Double
    Dim start As Integer = pos
    Do While IsDigit(Mid(src, pos, 1)) OrElse Mid(src, pos, 1) = "."
        pos += 1
    Loop
    Return Val(Mid(src, start, pos - start))
End Function

' ReadName reads a name made of letters and digits, in lower case.
Function ReadName() As String
    Dim start As Integer = pos
    Do While IsLetter(Mid(src, pos, 1)) OrElse IsDigit(Mid(src, pos, 1))
        pos += 1
    Loop
    Return LCase(Mid(src, start, pos - start))
End Function

' FindVar returns the slot of a variable, or 0.
Function FindVar(vname As String) As Integer
    Dim i As Integer
    For i = 1 To varCount
        If varName(i) = vname Then Return i
    Next
    Return 0
End Function

Function LookupVar(vname As String) As Double
    Dim i As Integer = FindVar(vname)
    If i > 0 Then Return varValue(i)
    Fail "unknown variable '" & vname & "'"
    Return 0
End Function

Sub SetVar(vname As String, value As Double)
    Dim i As Integer = FindVar(vname)
    If i = 0 Then
        If varCount = MAXVARS Then
            Fail "too many variables"
            Exit Sub
        End If
        varCount += 1
        i = varCount
        varName(i) = vname
    End If
    varValue(i) = value
End Sub

' CallFunction applies a built-in function to its argument.
Function CallFunction(fname As String, arg As Double) As Double
    Select Case fname
        Case "sqr"
            If arg < 0 Then
                Fail "sqr of a negative number"
            Else
                CallFunction = Sqr(arg)
            End If
        Case "sin"
            CallFunction = Sin(arg)
        Case "cos"
            CallFunction = Cos(arg)
        Case "abs"
            CallFunction = Abs(arg)
        Case "int"
            CallFunction = Int(arg)
        Case Else
            Fail "unknown function '" & fname & "'"
    End Select
End Function

Function ParseAtom() As Double
    Dim c As String = Peek()
    Dim word As String
    Dim value As Double = 0
    If c = "(" Then
        pos += 1
        value = ParseExpr()
        If Peek() = ")" Then
            pos += 1
        Else
            Fail "missing )"
        End If
    ElseIf IsDigit(c) OrElse c = "." Then
        value = ReadNumber()
    ElseIf IsLetter(c) Then
        word = ReadName()
        If Peek() = "(" Then
            pos += 1
            value = ParseExpr()
            If Peek() = ")" Then
                pos += 1
                value = CallFunction(word, value)
            Else
                Fail "missing )"
            End If
        Else
            value = LookupVar(word)
        End If
    ElseIf c = "" Then
        Fail "unexpected end of input"
    Else
        Fail "unexpected '" & c & "'"
    End If
    Return value
End Function

' ParsePower: the exponent is a unary, so 2 ^ 3 ^ 2 groups to the right.
Function ParsePower() As Double
    Dim base As Double = ParseAtom()
    If Peek() = "^" Then
        pos += 1
        Return base ^ ParseUnary()
    End If
    Return base
End Function

Function ParseUnary() As Double
    Dim c As String = Peek()
    If c = "-" Then
        pos += 1
        Return -ParseUnary()
    ElseIf c = "+" Then
        pos += 1
        Return ParseUnary()
    End If
    Return ParsePower()
End Function

Function ParseTerm() As Double
    Dim value As Double = ParseUnary()
    Dim rhs As Double
    Dim op As String
    Do While problem = ""
        op = Peek()
        If op <> "*" AndAlso op <> "/" Then Exit Do
        pos += 1
        rhs = ParseUnary()
        If op = "*" Then
            value *= rhs
        ElseIf rhs = 0 Then
            Fail "division by zero"
        Else
            value /= rhs
        End If
    Loop
    Return value
End Function

Function ParseExpr() As Double
    Dim value As Double = ParseTerm()
    Dim op As String
    Do While problem = ""
        op = Peek()
        If op <> "+" AndAlso op <> "-" Then Exit Do
        pos += 1
        If op = "+" Then
            value += ParseTerm()
        Else
            value -= ParseTerm()
        End If
    Loop
    Return value
End Function

' Nice rounds to 10 decimals, so 2.0000000000000004 prints as 2.
Function Nice(x As Double) As String
    If Abs(x) < 100000 Then Return Str(Int(x * 1E10 + 0.5) / 1E10)
    Return Str(x)
End Function

' Evaluate handles one input line: "name = expression" or an expression.
Sub Evaluate(entry As String)
    Dim target As String = ""
    Dim value As Double
    src = entry
    pos = 1
    problem = ""
    If IsLetter(Peek()) Then
        target = ReadName()
        If Peek() = "=" Then
            pos += 1
        Else
            target = ""
            pos = 1
        End If
    End If
    value = ParseExpr()
    If problem = "" AndAlso Peek() <> "" Then Fail "unexpected '" & Peek() & "'"
    If problem = "" AndAlso target <> "" Then SetVar target, value
    If problem = "" Then SetVar "ans", value
    If problem <> "" Then
        Color 12
        Print "  error: "; problem
    ElseIf target <> "" Then
        Color 11
        Print "  "; target; " = "; Nice(value)
    Else
        Color 10
        Print "  = "; Nice(value)
    End If
    Color 7
End Sub

Sub ShowHelp()
    Color 15
    Print "  Operators:  + - * / ^  and ( )"
    Print "  Functions:  sqr sin cos abs int"
    Print "  Variables:  name = expression;  ans is the last result"
    Print "  Commands:   vars  help  quit"
    Color 7
End Sub

Sub ShowVars()
    Dim i As Integer
    For i = 1 To varCount
        Print "  "; varName(i); " = "; Nice(varValue(i))
    Next
End Sub

Dim text As String
SetVar "pi", 3.141592653589793
SetVar "e", 2.718281828459045
SetVar "ans", 0
Cls
Color 14
Print "WasBas calculator"
Color 8
Print "Type an expression, name = expression, help or quit."
Color 7
Do
    Line Input "calc> "; text
    text = Trim(text)
    Select Case LCase(text)
        Case ""
            ' an empty line does nothing
        Case "quit", "exit"
            Exit Do
        Case "help"
            ShowHelp
        Case "vars"
            ShowVars
        Case Else
            Evaluate text
    End Select
Loop
Color 14
Print "Bye."
Color 7
