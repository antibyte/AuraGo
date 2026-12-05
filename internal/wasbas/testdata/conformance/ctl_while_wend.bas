' ctl_while_wend: While ... Wend with Continue While and Exit While
Dim n As Integer
While n < 10
    n += 1
    If n = 3 Then Continue While
    If n = 6 Then Exit While
    Print n;
Wend
Print
Print n
