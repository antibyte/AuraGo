' ctl_select_first_match: only the first matching Case runs; no match and no Case Else runs nothing
Dim x As Double = 2.5
Select Case x
    Case Is < 3
        Print "below 3"
    Case 2 To 4
        Print "2 to 4"
    Case Else
        Print "else"
End Select
Select Case 7
    Case 1 To 5
        Print "no"
End Select
Print "end"
