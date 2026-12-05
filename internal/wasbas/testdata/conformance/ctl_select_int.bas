' ctl_select_int: Select Case with single values, lists, To ranges, Is and Case Else
Dim n As Integer
For n = 0 To 12 Step 3
    Select Case n
        Case 0
            Print n; " zero"
        Case 1, 2, 3
            Print n; " small"
        Case 4 To 7
            Print n; " medium"
        Case Is > 10
            Print n; " large"
        Case Else
            Print n; " other"
    End Select
Next
