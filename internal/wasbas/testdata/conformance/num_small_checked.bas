' num_small_checked: under Option Checked On small-kind arithmetic raises error 6
' expect-error: 6 @ 9
Option Checked On
Dim a As Byte = 200
Dim b As Byte = 55
Print a + b
Dim h As Short = -32768
Print h + CShort(1)
Print a + b + CByte(1)
Print "never"
