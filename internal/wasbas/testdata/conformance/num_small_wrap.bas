' num_small_wrap: Byte, SByte, Short and UShort arithmetic wraps while Option Checked is off
Dim a As Byte = 200
Dim b As Byte = 100
Print a + b
Print b - a
Print a * b
Print Not a
Dim s As SByte = 100
Print s + s
Dim m As SByte = -128
Print -m
Dim h As Short = 32767
Print h + CShort(1)
Dim u As UShort = 0
Print u - CUShort(1)
