' ctl_loop_while: Loop While and Loop Until test after the body, so it runs at least once
Dim n As Integer = 10
Do
    Print n;
    n += 1
Loop While n < 3
Print
n = 0
Do
    n += 1
    Print n;
Loop Until n = 3
Print
