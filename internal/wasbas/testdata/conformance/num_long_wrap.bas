' num_long_wrap: Long arithmetic is 64-bit and wraps at its limits
Dim a As Long = 9223372036854775807
Dim i As Integer = 2147483647
Dim big As Long = 3000000000
Print a + 1
Print i + 1
Print CLng(i) + 1
Print big * 3
