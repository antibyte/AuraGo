' 1,000 digits of pi
' ----------------------------------------------------------------------------
' Shows: Long arithmetic in arrays, nested loops, carries and string padding.
'
' A spigot algorithm lets the digits of pi drip out four at a time, using
' nothing but integer arithmetic. It starts from the series
'   pi = 2 + 1/3 * (2 + 2/5 * (2 + 3/7 * (2 + ...)))
' and treats it as a number in a mixed radix whose digits are all 2. Each
' pass multiplies that number by 10,000 and carries from right to left; the
' integer part that falls out is the next group of four decimals. Each group
' needs 14 terms less than the one before, so the work shrinks as it goes.
' A group can come out as 10,000 or more; Normalize pushes that carry into
' the groups before it at the end. Two extra groups guard the last digits.

Const DECIMALS = 1000
Const GROUPCOUNT = (DECIMALS + 1 + 3) \ 4 + 2
Const TERMCOUNT = GROUPCOUNT * 14

' Spigot fills groups(1 To GROUPCOUNT) with four digits each, before the
' carries are fixed. terms holds the digits of the mixed-radix number.
Sub Spigot(terms() As Long, groups() As Long)
    Dim b As Integer
    Dim k As Integer
    Dim c As Integer = TERMCOUNT
    Dim d As Long
    Dim den As Long
    Dim carry As Long = 0
    For b = 0 To TERMCOUNT - 1
        terms(b) = 2000
    Next
    For k = 1 To GROUPCOUNT
        d = 0
        For b = c To 2 Step -1
            d += terms(b) * 10000
            den = 2 * b - 1
            terms(b) = d Mod den
            d = (d \ den) * (b - 1)
        Next
        d += terms(1) * 10000
        terms(1) = 0
        groups(k) = carry + d \ 10000
        carry = d Mod 10000
        c -= 14
    Next
End Sub

' Normalize moves the carry of every group of 10,000 or more to the left.
Sub Normalize(groups() As Long)
    Dim k As Integer
    For k = GROUPCOUNT To 2 Step -1
        groups(k - 1) += groups(k) \ 10000
        groups(k) = groups(k) Mod 10000
    Next
End Sub

' PadLeft right-aligns text in a field of the given width.
Function PadLeft(text As String, size As Integer) As String
    If Len(text) >= size Then Return text
    Return Space(size - Len(text)) & text
End Function

' Fixed2 writes a number of zero or more with two decimals: 0.5 -> "0.50".
Function Fixed2(x As Double) As String
    Dim hundredths As Long = CLng(Int(x * 100 + 0.5))
    Return Str(hundredths \ 100) & "." & Right("0" & Str(hundredths Mod 100), 2)
End Function

Dim termArr(TERMCOUNT) As Long
Dim groupArr(1 To GROUPCOUNT) As Long
Dim digits As String = ""
Dim k As Integer
Dim r As Integer
Dim blk As Integer

Dim started As Double = Timer
Spigot termArr, groupArr
Normalize groupArr
' Four digits per group; the two guard groups are left out. The first group
' is 3141, so digits holds "3" followed by the decimals.
For k = 1 To GROUPCOUNT - 2
    digits &= Right("000" & Str(groupArr(k)), 4)
Next
Dim seconds As Double = Timer - started
If seconds < 0 Then seconds += 86400 ' the clock passed midnight

Cls
Color 14
Print "  1,000 decimals of pi from a spigot algorithm"
Color 8
Print "  " & TERMCOUNT & " terms of a mixed-radix series, Long integers only"
Print
For r = 0 To 19
    If r = 0 Then
        Color 15
        Print "  3.";
    Else
        Print "    ";
    End If
    Color 11
    For blk = 0 To 4
        Print Mid(digits, 2 + 50 * r + 10 * blk, 10); " ";
    Next
    Color 8
    Print PadLeft(Str(50 * (r + 1)), 5)
Next
Print
Color 7
Print "  Time: "; Fixed2(seconds); " s";
