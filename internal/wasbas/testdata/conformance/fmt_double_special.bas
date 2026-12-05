' fmt_double_special: IEEE division by zero gives Inf and NaN, overflow gives Inf, minus zero prints as 0
Dim z As Double = 0
Dim one As Double = 1
Dim big As Double = 1e308
Print one / z
Print -one / z
Print z / z
Print -z
Print "[" & Str(one / z) & "]"
Print big * 10
