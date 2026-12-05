' err_checked_in_sub: a checked Long overflow inside a Sub is reported at the Sub's statement line
' expect-error: 6 @ 6
Option Checked On
Sub Grow(v As Long)
    Print v
    Print v * 10
End Sub
Grow 1
Grow 1000000000000000000
