' ctl_do_exit_continue: Exit Do and Continue Do in a plain Do ... Loop
Dim n As Integer
Do
    n += 1
    If n Mod 2 = 0 Then Continue Do
    If n > 7 Then Exit Do
    Print n;
Loop
Print
Print n
