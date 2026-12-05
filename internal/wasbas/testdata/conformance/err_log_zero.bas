' err_log_zero: Log of zero raises error 5
' expect-error: 5 @ 5
Dim x As Double = 1
Print Int(Log(x) * 1000 + 0.5)
Print Log(x - 1)
