' ctl_exit_select: Exit Select leaves the Select block early
Dim i As Integer
For i = 1 To 3
    Select Case i
        Case 2
            Print "two";
            If i = 2 Then Exit Select
            Print " never";
        Case Else
            Print i;
    End Select
    Print "|";
Next
Print
