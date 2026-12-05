' err_mod_zero: Mod by zero raises error 11, also with Long operands
' expect-error: 11 @ 7
Dim a As Long = 7
Dim b As Long = 0
Print a Mod 2
b = b * 3
Print a Mod b
