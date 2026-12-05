' ctl_goto_forward: GoTo forward skips statements; GoTo backward repeats them
Dim n As Integer
Print "start"
GoTo Skip
Print "never"
Skip:
n += 1
Print "pass"; n
If n < 3 Then GoTo Skip
Print "end"
