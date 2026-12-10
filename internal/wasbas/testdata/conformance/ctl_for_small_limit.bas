' ctl_for_small_limit: a modern small counter ends at the type limit instead of wrapping
Dim n As Integer = 0
Dim i As Byte
For i = 0 To 255
  n = n + 1
Next
Print n
Dim s As Short
n = 0
For s = 32765 To 32767
  n = n + 1
Next
Print n
Dim b As SByte
n = 0
For b = 0 To -128 Step -1
  n = n + 1
Next
Print n
