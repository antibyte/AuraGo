' arr_packed_small: Byte, SByte, Short and UShort arrays (8- and 16-bit storage) keep their extremes
Type PackRec
    c(2) As Byte
End Type
Sub PutShort(a() As Short, k As Integer, v As Short)
    a(k) = v
End Sub
Sub DoubleU(ByRef x As UShort)
    x = x + x
End Sub
Dim b(2) As Byte
b(1) = 255
b(2) = 128
Print b(0); b(1); b(2)
Dim sb(1 To 3) As SByte
sb(1) = -128
sb(2) = 127
sb(3) = -1
Print LBound(sb); UBound(sb); sb(1); sb(2); sb(3)
Dim s() As Short
ReDim s(3)
PutShort s, 0, -32768
PutShort s, 3, 32767
Print s(0); s(1); s(2); s(3)
Dim u(1) As UShort
u(0) = 65535
u(1) = 30000
DoubleU u(1)
Print u(0); u(1)
Dim total As Long
For Each bv As Byte In b
    total += bv
Next
For Each sv As SByte In sb
    total += sv
Next
For Each hv As Short In s
    total += hv
Next
For Each uv As UShort In u
    total += uv
Next
Print "sum " & total
ReDim Preserve s(5)
s(5) = -2
Print UBound(s); s(0); s(3); s(4); s(5)
Dim p As PackRec, q As PackRec
p.c(1) = 250
q = p
q.c(1) = 7
Print p.c(1); q.c(1)
Dim e() As Byte
ReDim e(1)
e(1) = 200
Erase e
Print UBound(e)
ReDim e(1)
Print e(0); e(1)
