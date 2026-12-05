Option Foo ' expect: WB1025 @1:8
Dim i As Integer
Option Checked ' expect: WB1026 @3:1
Select Case i
Case Else
    Print 1
Case 1 ' expect: WB1017 @7:1
    Print 2
End Select
If i > 0 Then
    Print 1
Else
    Print 2
ElseIf i < 0 Then ' expect: WB1018 @14:1
    Print 3
End If
Type P
    x ' expect: WB1029 @18:5
End Type
Sub S()
    Return 1 ' expect: WB1022 @21:5
    Type T ' expect: WB1019 @22:5
        y As Integer
    End Type
End Sub
Function F() As Integer
    Return ' expect: WB1023 @27:5
End Function
While i < 3 ' expect: WB1013 @29:1
    i += 1
