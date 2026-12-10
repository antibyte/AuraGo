' small_types: Byte, SByte, Short, UShort, CByte and the overload tie-break (P4b-7, section 6.6)
Dim n As Integer = 200
Dim b As Byte = n ' expect: WB2105 @3:17
Dim c As Byte = CByte(n)
Dim s As SByte = -5
Dim u As UShort = 65535
Dim h As Short = s + c
Function Pick(a As Short, b As UShort) As String
    Return "short"
End Function
Function Pick(a As Integer, b As Short) As Integer
    Return 2
End Function
Dim r As String = Pick(s, c)
Print b; c; h; u; r
