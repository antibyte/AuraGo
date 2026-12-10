' num_small_convert: CByte..CUShort round half to even, widen freely and raise 6 out of range
' expect-error: 6 @ 13
Dim n As Integer = 255
Dim b As Byte = CByte(n)
Print b
Print CSByte(-128.4); CShort(2.5); CShort(3.5)
Print CUShort(65535.4)
Dim l As Long = b
Dim d As Double = b
Print l + 1; d / 2
Dim k As Integer = CByte(7) * 1000
Print k
Print CByte(n + 1)
