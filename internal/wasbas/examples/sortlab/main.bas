' SortLab
' ----------------------------------------------------------------------------
' Shows: TYPE records, arrays of records, ByRef parameters, recursion, a
' home-made random number generator and a bar chart.
'
' Five sort algorithms sort the same 3,000 records. A record has a key, an id
' and a tag. Records compare by key, and by id when the keys are equal, so
' every algorithm must end with exactly the same order. Less counts the
' comparisons and SwapRec the swaps. Both take their records ByRef, so a
' record is never copied just to look at it. The keys come from a linear
' congruential generator (LCG) with a fixed seed: every run sorts the same
' data on every computer.

Const N = 3000
Const ALGOS = 5
Const BARWIDTH = 46

Type Rec
    key As Integer
    id As Integer
    tag As String
End Type

Dim master(1 To N) As Rec
Dim recs(1 To N) As Rec
Dim buf(1 To N) As Rec
Dim spare As Rec
Dim pivot As Rec
Dim compares As Long
Dim swaps As Long
Dim seed As Long = 20261205

' NextRandom advances the LCG and returns a number from 0 to span - 1. The
' high bits of the state are the most random ones.
Function NextRandom(ByRef state As Long, span As Integer) As Integer
    state = (state * 1103515245 + 12345) Mod 2147483648
    Return CInt((state \ 65536) Mod span)
End Function

' Less reports whether record a sorts before record b.
Function Less(ByRef a As Rec, ByRef b As Rec) As Boolean
    compares += 1
    If a.key <> b.key Then Return a.key < b.key
    Return a.id < b.id
End Function

' SwapRec exchanges two records; spare holds one of them for a moment.
Sub SwapRec(ByRef a As Rec, ByRef b As Rec)
    swaps += 1
    spare = a
    a = b
    b = spare
End Sub

' Shell sort: insertion sort over the shrinking gaps 1093, 364, ..., 4, 1.
Sub ShellSort()
    Dim gap As Integer = 1
    Dim i As Integer, j As Integer
    Do While gap < N \ 3
        gap = gap * 3 + 1
    Loop
    Do While gap >= 1
        For i = gap + 1 To N
            j = i
            Do While j > gap
                If Not Less(recs(j), recs(j - gap)) Then Exit Do
                SwapRec recs(j), recs(j - gap)
                j -= gap
            Loop
        Next
        gap \= 3
    Loop
End Sub

' Comb sort: bubble sort over gaps that shrink by a factor of 1.3.
Sub CombSort()
    Dim gap As Integer = N
    Dim sorted As Boolean = False
    Dim i As Integer
    Do While (gap > 1) Or (Not sorted)
        gap = (gap * 10) \ 13
        If gap < 1 Then gap = 1
        sorted = True
        For i = 1 To N - gap
            If Less(recs(i + gap), recs(i)) Then
                SwapRec recs(i), recs(i + gap)
                sorted = False
            End If
        Next
    Loop
End Sub

' Heap sort: SiftDown lets a record sink until both children are smaller.
Sub SiftDown(start As Integer, last As Integer)
    Dim root As Integer = start
    Dim child As Integer
    Do While root * 2 <= last
        child = root * 2
        If child < last AndAlso Less(recs(child), recs(child + 1)) Then child += 1
        If Not Less(recs(root), recs(child)) Then Exit Sub
        SwapRec recs(root), recs(child)
        root = child
    Loop
End Sub

Sub HeapSort()
    Dim i As Integer
    For i = N \ 2 To 1 Step -1
        SiftDown i, N
    Next
    For i = N To 2 Step -1
        SwapRec recs(1), recs(i)
        SiftDown 1, i - 1
    Next
End Sub

' Merge sort: sort both halves, then merge them through buf. It moves
' records instead of swapping them; each move counts in swaps.
Sub MergeSort(lo As Integer, hi As Integer)
    Dim middle As Integer, i As Integer, j As Integer, k As Integer
    If hi <= lo Then Exit Sub
    middle = (lo + hi) \ 2
    MergeSort lo, middle
    MergeSort middle + 1, hi
    i = lo
    j = middle + 1
    For k = lo To hi
        If j > hi OrElse (i <= middle AndAlso (Not Less(recs(j), recs(i)))) Then
            buf(k) = recs(i)
            i += 1
        Else
            buf(k) = recs(j)
            j += 1
        End If
    Next
    For k = lo To hi
        recs(k) = buf(k)
    Next
    swaps += hi - lo + 1
End Sub

' Quick sort: the median of three records is the pivot; then both parts are
' sorted on their own.
Sub QuickSort(lo As Integer, hi As Integer)
    Dim middle As Integer, i As Integer, j As Integer
    If hi <= lo Then Exit Sub
    middle = (lo + hi) \ 2
    If Less(recs(middle), recs(lo)) Then SwapRec recs(middle), recs(lo)
    If Less(recs(hi), recs(lo)) Then SwapRec recs(hi), recs(lo)
    If Less(recs(hi), recs(middle)) Then SwapRec recs(hi), recs(middle)
    pivot = recs(middle)
    i = lo
    j = hi
    Do While i <= j
        Do While Less(recs(i), pivot)
            i += 1
        Loop
        Do While Less(pivot, recs(j))
            j -= 1
        Loop
        If i <= j Then
            SwapRec recs(i), recs(j)
            i += 1
            j -= 1
        End If
    Loop
    QuickSort lo, j
    QuickSort i, hi
End Sub

' MakeRecords fills master with random keys from 0 to 9999 and short tags.
Sub MakeRecords()
    Dim i As Integer
    For i = 1 To N
        master(i).key = NextRandom(seed, 10000)
        master(i).id = i
        master(i).tag = Chr(65 + NextRandom(seed, 26)) & Chr(97 + NextRandom(seed, 26)) & Chr(97 + NextRandom(seed, 26))
    Next
End Sub

' ResetRecords copies the unsorted records into recs (a deep copy each).
Sub ResetRecords()
    Dim i As Integer
    For i = 1 To N
        recs(i) = master(i)
    Next
End Sub

' IsSorted checks the order and that every id is still there.
Function IsSorted() As Boolean
    Dim i As Integer
    Dim idSum As Long = recs(1).id
    For i = 2 To N
        If Less(recs(i), recs(i - 1)) Then Return False
        idSum += recs(i).id
    Next
    Return idSum = CLng(N) * (N + 1) \ 2
End Function

' Grouped writes a number with thousands separators: 34815 -> "34,815".
Function Grouped(value As Long) As String
    Dim digits As String = Str(value)
    Dim tail As String = ""
    Do While Len(digits) > 3
        tail = "," & Right(digits, 3) & tail
        digits = Left(digits, Len(digits) - 3)
    Loop
    Return digits & tail
End Function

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

Dim names(1 To ALGOS) As String, okay(1 To ALGOS) As Boolean
Dim compareCount(1 To ALGOS) As Long, swapCount(1 To ALGOS) As Long
Dim seconds(1 To ALGOS) As Double
Dim started As Double
Dim algo As Integer, slot As Integer
Dim most As Long = 1

MakeRecords
For algo = 1 To ALGOS
    Read names(algo)
    ResetRecords
    compares = 0
    swaps = 0
    started = Timer
    Select Case algo
        Case 1
            ShellSort
        Case 2
            CombSort
        Case 3
            HeapSort
        Case 4
            MergeSort 1, N
        Case Else
            QuickSort 1, N
    End Select
    seconds(algo) = Timer - started
    If seconds(algo) < 0 Then seconds(algo) += 86400 ' the clock passed midnight
    compareCount(algo) = compares
    swapCount(algo) = swaps
    okay(algo) = IsSorted()
    If compareCount(algo) + swapCount(algo) > most Then most = compareCount(algo) + swapCount(algo)
Next

Cls
Color 14: Print "  SortLab - five algorithms sort the same "; Grouped(N); " records"
Color 8: Print "  Records compare by key (0 to 9999), then by id. Data from a fixed-seed LCG."
Print
Color 15: Print "  "; Left("algorithm" & Space(14), 14); PadLeft("compares", 10); PadLeft("swaps", 10); PadLeft("check", 9); PadLeft("time", 9)
Color 8: Print "  "; String(52, &H2500)
For algo = 1 To ALGOS
    Color 7: Print "  "; Left(names(algo) & Space(14), 14);
    Color 11: Print PadLeft(Grouped(compareCount(algo)), 10);
    Color 13: Print PadLeft(Grouped(swapCount(algo)), 10);
    If okay(algo) Then
        Color 10: Print PadLeft("sorted", 9);
    Else
        Color 12: Print PadLeft("WRONG", 9);
    End If
    Color 7: Print PadLeft(Fixed2(seconds(algo)) & " s", 9)
Next
Color 8: Print "  "; String(52, &H2500)
Print
' The chart: heavy bars for comparisons, light bars for swaps, scaled to the
' algorithm with the most work.
Color 7: Print "  "; Left("work:" & Space(14), 14);
Color 11: Print String(3, &H2501); " compares   ";
Color 13: Print String(3, &H2500); " swaps"
For algo = 1 To ALGOS
    Color 7: Print "  "; Left(names(algo) & Space(14), 14);
    Color 11: Print String(CInt(compareCount(algo) * BARWIDTH \ most), &H2501);
    Color 13: Print String(CInt(swapCount(algo) * BARWIDTH \ most), &H2500)
Next
Print
Color 7: Print "  Smallest keys:";
For slot = 1 To 5
    Print "  " & recs(slot).key & " (" & recs(slot).tag & ")";
Next
Print
Color 8: Print "  Merge sort moves records through a buffer; its swaps column counts moves."
Print "  An insertion sort would need about "; Grouped(CLng(N) * (N - 1) \ 4); " compares here."
Color 7: Print "  Press a key.";
Sleep

Data "Shell sort", "Comb sort", "Heap sort", "Merge sort", "Quick sort"
