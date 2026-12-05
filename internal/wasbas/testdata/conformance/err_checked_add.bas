' err_checked_add: under Option Checked On an Integer overflow raises error 6
' expect-error: 6 @ 7
Option Checked On
Dim a As Integer = 2147483646
a = a + 1
Print a
a = a + 1
Print "never"
