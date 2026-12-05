' err_div_zero: / by zero gives Inf, \ by zero raises error 11 at its statement
' expect-error: 11 @ 6
Dim z As Integer
Print "before"
Print 10 / z
Print 10 \ z
Print "after"
