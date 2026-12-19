' num_checked_overflow_edges: checked Long and Integer arithmetic around the limits of 32 and 64 bits
Option Checked On
Dim bad As Integer
Dim sig As Long
Sub Note(ok As Boolean, v As Long)
    If ok Then
        sig = sig Xor (v * 31 + 7)
    Else
        bad = bad + 1
    End If
End Sub
Sub Run(x As Long, y As Long)
    Try
        Note(True, x * y)
    Catch e As RuntimeError
        Note(False, 0)
    End Try
    Try
        Note(True, x + 9223372036854775800)
    Catch e As RuntimeError
        Note(False, 0)
    End Try
    Try
        Note(True, x + -9223372036854775807)
    Catch e As RuntimeError
        Note(False, 0)
    End Try
    Try
        Note(True, x - 9223372036854775800)
    Catch e As RuntimeError
        Note(False, 0)
    End Try
    Try
        Note(True, x - -9223372036854775807)
    Catch e As RuntimeError
        Note(False, 0)
    End Try
    Try
        Note(True, 5 + x)
    Catch e As RuntimeError
        Note(False, 0)
    End Try
End Sub
Sub RunInt(x As Integer)
    Try
        Note(True, x + 2147483640)
    Catch e As RuntimeError
        Note(False, 0)
    End Try
    Try
        Note(True, x - 2147483647)
    Catch e As RuntimeError
        Note(False, 0)
    End Try
    Try
        Note(True, x - -2147483647)
    Catch e As RuntimeError
        Note(False, 0)
    End Try
End Sub
Dim v(13) As Long
v(0) = 0: v(1) = 1: v(2) = -1: v(3) = 2147483647: v(4) = -2147483648: v(5) = 2147483648: v(6) = -2147483649
v(7) = 4294967296: v(8) = 3037000500: v(9) = 3037000499: v(10) = 9223372036854775807
v(11) = -9223372036854775807 - 1: v(12) = 4611686018427387904: v(13) = -4611686018427387904
Dim i As Integer
Dim j As Integer
For i = 0 To 13
    For j = 0 To 13
        Run(v(i), v(j))
    Next
Next
Print bad; sig
bad = 0
RunInt(0): RunInt(-1): RunInt(1): RunInt(2147483647): RunInt(-2147483647): RunInt(-2147483647 - 1)
Print bad
