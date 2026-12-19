' str_eq_fast: = and <> on strings: same reference, equal length with a different last unit,
' the empty string on either side, a lone surrogate, Select Case and a Map key
Function Same(a As String) As Boolean
  Same = (a = a)
End Function
Dim e As String = ""
Dim x As String = "abc"
Dim y As String = "abd"
Dim z As String = "ab" + "c"
Dim lone As String = Chr$(55296)
Dim lone2 As String = Chr$(55296)
Print x = x, x = y, x = z, x <> z, x <> y
Print e = "", "" = e, x = "", "" = x, x <> "", "" <> x, e <> ""
Print lone = lone2, lone = Chr$(55297), lone = "", Len(lone)
Print Same(x), Same(e), Same(lone)
Print Mid$(x, 1, 0) = "", Left$(x, 0) <> "", Mid$(x, 4) = ""
Dim k As Integer
For k = 1 To 3
  Select Case Mid$(x, k, 1)
    Case "a"
      Print "A";
    Case "c", ""
      Print "C";
    Case Else
      Print "?";
  End Select
Next
Print
Select Case e
  Case "x"
    Print "x"
  Case ""
    Print "empty"
End Select
Print x < y, x >= z, e < x
