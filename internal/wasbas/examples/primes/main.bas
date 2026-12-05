' Prime sieve to two million
' ----------------------------------------------------------------------------
' Shows: Boolean arrays, array parameters, integer loops, string formatting
' and raw speed.
'
' The sieve of Eratosthenes crosses out every multiple of every prime; the
' numbers that are left are the primes. This version runs on a 2-3 wheel: it
' stores only numbers of the form 6k - 1 and 6k + 1, because every other
' number is divisible by 2 or 3. That saves two thirds of the memory and of
' the work. Slot i stands for the number 3 * i + 1 + (i And 1):
' 1, 5, 7, 11, 13, 17, 19, 23, 25, ...
' The table counts the primes below each power of ten. The share column and
' the bars show how the primes thin out as the numbers grow.

Const LIMIT = 2000000
Const SLOTS = LIMIT \ 3 + 1
Const ROWCOUNT = 7
Const BARWIDTH = 30

' NumberAt returns the number that slot i stands for.
Function NumberAt(i As Integer) As Integer
    Return 3 * i + 1 + (i And 1)
End Function

' Sieve crosses out the composite numbers. The multiples of a prime p that
' survive the wheel are p * m with m = 6k - 1 or m = 6k + 1, from m = p on.
' They form two chains that grow by 6 * p, which is 2 * p slots.
Sub Sieve(crossed() As Boolean)
    Dim i As Integer = 1
    Dim p As Integer = 5
    Dim j As Integer
    Dim stride As Integer
    crossed(0) = True ' slot 0 is the number 1, which is not a prime
    Do While p * p < LIMIT
        If Not crossed(i) Then
            stride = 2 * p
            ' First chain: p * p, p * (p + 6), p * (p + 12), ...
            j = (p * p) \ 3
            Do While j < SLOTS
                crossed(j) = True
                j += stride
            Loop
            ' Second chain: from p * (p + 2) if p = 6k - 1, else from p * (p + 4).
            j = (p * (p + 4 - 2 * (i And 1))) \ 3
            Do While j < SLOTS
                crossed(j) = True
                j += stride
            Loop
        End If
        i += 1
        p = NumberAt(i)
    Loop
End Sub

' CountPrimes counts the slots first to last that are not crossed out.
Function CountPrimes(crossed() As Boolean, first As Integer, last As Integer) As Integer
    Dim i As Integer
    Dim count As Integer = 0
    For i = first To last
        If Not crossed(i) Then count += 1
    Next
    Return count
End Function

' LastSlotBelow returns the highest slot whose number is below ceiling.
Function LastSlotBelow(ceiling As Integer) As Integer
    Dim i As Integer = (ceiling - 1) \ 3
    Do While NumberAt(i) >= ceiling
        i -= 1
    Loop
    Return i
End Function

' Grouped writes n with thousands separators: 148933 -> "148,933".
Function Grouped(n As Integer) As String
    Dim digits As String = Str(n)
    Dim tail As String = ""
    Do While Len(digits) > 3
        tail = "," & Right(digits, 3) & tail
        digits = Left(digits, Len(digits) - 3)
    Loop
    Return digits & tail
End Function

' Fixed2 writes a number of zero or more with two decimals: 7.8498 -> "7.85".
Function Fixed2(x As Double) As String
    Dim hundredths As Long = CLng(Int(x * 100 + 0.5))
    Return Str(hundredths \ 100) & "." & Right("0" & Str(hundredths Mod 100), 2)
End Function

' PadLeft right-aligns text in a field of the given width.
Function PadLeft(text As String, size As Integer) As String
    If Len(text) >= size Then Return text
    Return Space(size - Len(text)) & text
End Function

Dim composite(SLOTS - 1) As Boolean
Dim bounds(1 To ROWCOUNT) As Integer
Dim below(1 To ROWCOUNT) As Integer
Dim k As Integer
Dim fromSlot As Integer = 0
Dim toSlot As Integer
Dim found As Integer = 2 ' the wheel skips 2 and 3, so they are counted here
Dim share As Double

bounds(1) = 10
For k = 2 To ROWCOUNT - 1
    bounds(k) = bounds(k - 1) * 10
Next
bounds(ROWCOUNT) = LIMIT

Dim started As Double = Timer
Sieve composite
' Count range by range, so the sieve is scanned only once.
For k = 1 To ROWCOUNT
    toSlot = LastSlotBelow(bounds(k))
    found += CountPrimes(composite, fromSlot, toSlot)
    below(k) = found
    fromSlot = toSlot + 1
Next
' The largest prime is in the last slot that is not crossed out.
Dim largest As Integer = SLOTS - 1
Do While composite(largest)
    largest -= 1
Loop
Dim seconds As Double = Timer - started
If seconds < 0 Then seconds += 86400 ' the clock passed midnight

Cls
Color 14
Print "  Prime sieve to "; Grouped(LIMIT)
Color 8
Print "  Sieve of Eratosthenes on a 2-3 wheel: only 6k - 1 and 6k + 1 are stored."
Print
Color 15
Print PadLeft("below", 13); PadLeft("primes", 13); PadLeft("share", 10)
Color 8
Print "  "; String(72, &H2500)
For k = 1 To ROWCOUNT
    share = below(k) * 100 / bounds(k)
    Color 7
    Print PadLeft(Grouped(bounds(k)), 13);
    Color 10
    Print PadLeft(Grouped(below(k)), 13);
    Color 11
    Print PadLeft(Fixed2(share), 10); " %   ";
    Color 14
    Print String(CInt(Int(share * BARWIDTH / 40 + 0.5)), &H2501)
Next
Color 8
Print "  "; String(72, &H2500)
Print
Color 7
Print "  Largest prime below "; Grouped(LIMIT); ": ";
Color 15
Print Grouped(NumberAt(largest))
Color 7
Print "  Numbers in the sieve: "; Grouped(SLOTS); " of "; Grouped(LIMIT); " (one third)"
Print "  Time: "; Fixed2(seconds); " s"
