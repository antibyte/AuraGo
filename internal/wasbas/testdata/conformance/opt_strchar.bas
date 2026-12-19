' opt_strchar: Mid$(s, k, 1) compared with one-character constants, through a variable with
' several compares, Select Case, two Mids against each other, past the end, and an error 5 for k < 1
' expect-error: 5 @ 57
Function Kind(s As String, i As Integer) As Integer
  Dim c As String = Mid$(s, i, 1)
  If c = "a" Then
    Kind = 1
  ElseIf c = "b" Then
    Kind = 2
  ElseIf c < "a" Then
    Kind = 3
  Else
    Kind = 4
  End If
End Function
Function Cls(s As String, i As Integer) As String
  Dim c As String = Mid$(s, i, 1)
  Select Case c
    Case "x", "y"
      Cls = "xy"
    Case ""
      Cls = "end"
    Case Else
      Cls = "other"
  End Select
End Function
Dim s As String = "abXyz" + Chr$(55296) + "!"
Dim t As String = "ba"
Dim i As Integer
Dim n As Integer
For i = 1 To Len(s) + 2
  Print Kind(s, i);
Next
Print
For i = 1 To Len(s) + 1
  Print Cls(s, i); " ";
Next
Print
For i = 1 To Len(s) + 1
  If Mid$(s, i, 1) = "" Then n = n + 100
  If Mid$(s, i, 1) <> "" Then n = n + 1
  If Mid$(s, i, 1) > "X" Then n = n + 10000
  If "b" >= Mid$(s, i, 1) Then n = n + 1000000
Next
Print n
n = 0
For i = 1 To 2
  If Mid$(s, i, 1) = Mid$(t, i, 1) Then n = n + 1
  If Mid$(s, i, 1) < Mid$(t, i, 1) Then n = n + 10
  If Mid$(s, 3 + i, 1) = Mid$(t, 3, 1) Then n = n + 100
Next
Print n
Dim keep As String = Mid$(s, 1, 1)
If keep = "a" Then Print "kept " + keep
Print Mid$(s, 6, 1) = Chr$(55296), Mid$(s, 6, 1) > "z", Asc(Mid$(s, 2, 1))
i = 0
If Mid$(s, i, 1) = "a" Then Print "never"
