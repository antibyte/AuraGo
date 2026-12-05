' ctl_do_while: Do While and Do Until test before the body
Dim n As Integer = 1
Do While n < 100
    n *= 3
Loop
Print n
n = 1
Do Until n >= 100
    n *= 2
Loop
Print n
Do While False
    Print "never"
Loop
Print "end"
