' gen_stack_rpn: Stack(Of Double) evaluates postfix, Stack(Of String) checks brackets and a Stack of TYPE values undoes moves
Function Rpn(expr As String) As Double
    Dim vals As New Stack(Of Double)
    Dim src As String = expr & " "
    Dim tok As String
    Dim i As Integer
    Dim a As Double
    Dim b As Double
    For i = 1 To Len(src)
        If Mid(src, i, 1) <> " " Then
            tok &= Mid(src, i, 1)
        ElseIf tok <> "" Then
            If InStr("+-*/", tok) > 0 Then
                b = vals.Pop()
                a = vals.Pop()
                If tok = "+" Then vals.Push(a + b)
                If tok = "-" Then vals.Push(a - b)
                If tok = "*" Then vals.Push(a * b)
                If tok = "/" Then vals.Push(a / b)
            Else
                vals.Push(Val(tok))
            End If
            tok = ""
        End If
    Next
    Return vals.Pop()
End Function
Function Balanced(s As String) As Boolean
    Dim pending As New Stack(Of String)
    Dim i As Integer
    Dim ch As String
    For i = 1 To Len(s)
        ch = Mid(s, i, 1)
        If InStr("([{", ch) > 0 Then
            pending.Push(ch)
        ElseIf InStr(")]}", ch) > 0 Then
            If pending.Count = 0 Then Return False
            If InStr("([{", pending.Pop()) <> InStr(")]}", ch) Then Return False
        End If
    Next
    Return pending.Count = 0
End Function
Type Cursor
    Row As Integer
    Col As Integer
End Type
Print "rpn " & Rpn("3 4 + 2 *") & " " & Rpn("5 1 2 + 4 * + 4 +") & " " & Rpn("7 2 /") & " " & Rpn("10")
Print "brackets " & Balanced("(a[b]{c})") & " " & Balanced("(]") & " " & Balanced("((") & " " & Balanced(")") & " " & Balanced("")
Dim undo As New Stack(Of Cursor)
Dim cs As Cursor
Dim m As Integer
For m = 1 To 4
    undo.Push(cs)
    cs.Row += m
    cs.Col += m * 2
Next
Print "at " & cs.Row & "," & cs.Col & " saved " & undo.Count
cs = undo.Pop()
Dim top As Cursor = undo.Peek()
Print "undone " & cs.Row & "," & cs.Col & " top " & top.Row & " left " & undo.Count
