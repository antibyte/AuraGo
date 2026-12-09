' collections.bas: the generic collections of the prelude (Part 0 section 7.2).
' Insertion order is preserved everywhere, so iteration is deterministic.
' __Equals, __Hash and __Raise are the prelude intrinsics (section 7.3).

Public Class List(Of T)
    Private buf() As T
    Private cnt As Integer

    Public Sub New()
    End Sub

    Public ReadOnly Property Count As Integer
        Get
            Return cnt
        End Get
    End Property

    Public Default Property Item(index As Integer) As T
        Get
            If index < 0 OrElse index >= cnt Then __Raise(9)
            Return buf(index)
        End Get
        Set(value As T)
            If index < 0 OrElse index >= cnt Then __Raise(9)
            buf(index) = value
        End Set
    End Property

    Public Sub Add(item As T)
        Grow(cnt + 1)
        buf(cnt) = item
        cnt += 1
    End Sub

    Public Sub Insert(index As Integer, item As T)
        Dim i As Integer
        If index < 0 OrElse index > cnt Then __Raise(9)
        Grow(cnt + 1)
        For i = cnt To index + 1 Step -1
            buf(i) = buf(i - 1)
        Next
        buf(index) = item
        cnt += 1
    End Sub

    Public Sub RemoveAt(index As Integer)
        Dim i As Integer
        If index < 0 OrElse index >= cnt Then __Raise(9)
        For i = index To cnt - 2
            buf(i) = buf(i + 1)
        Next
        cnt -= 1
    End Sub

    Public Function Remove(item As T) As Boolean
        Dim i As Integer = IndexOf(item)
        If i < 0 Then Return False
        RemoveAt(i)
        Return True
    End Function

    ' RemoveAll calls match once per item, in order, and keeps the order of
    ' the items it keeps.
    Public Function RemoveAll(match As Function(T) As Boolean) As Integer
        Dim kept As Integer
        Dim gone As Integer
        Dim i As Integer
        For i = 0 To cnt - 1
            If Not match(buf(i)) Then
                buf(kept) = buf(i)
                kept += 1
            End If
        Next
        gone = cnt - kept
        cnt = kept
        Return gone
    End Function

    Public Sub Clear()
        Erase buf
        cnt = 0
    End Sub

    Public Function Contains(item As T) As Boolean
        Return IndexOf(item) >= 0
    End Function

    Public Function IndexOf(item As T) As Integer
        Dim i As Integer
        For i = 0 To cnt - 1
            If __Equals(buf(i), item) Then Return i
        Next
        Return -1
    End Function

    ' Sort is a bottom-up merge sort. It is stable: on a tie the item of the
    ' left run goes first.
    Public Sub Sort(compare As Function(T, T) As Integer)
        Dim tmp() As T
        Dim stride As Integer = 1
        Dim lo As Integer
        Dim md As Integer
        Dim hi As Integer
        Dim i As Integer
        Dim j As Integer
        Dim k As Integer
        If cnt < 2 Then Return
        ReDim tmp(cnt - 1)
        Do While stride < cnt
            lo = 0
            Do While lo < cnt
                md = lo + stride
                If md > cnt Then md = cnt
                hi = md + stride
                If hi > cnt Then hi = cnt
                i = lo
                j = md
                For k = lo To hi - 1
                    If i < md AndAlso (j >= hi OrElse compare(buf(i), buf(j)) <= 0) Then
                        tmp(k) = buf(i)
                        i += 1
                    Else
                        tmp(k) = buf(j)
                        j += 1
                    End If
                Next
                lo = hi
            Loop
            For k = 0 To cnt - 1
                buf(k) = tmp(k)
            Next
            stride *= 2
        Loop
    End Sub

    Public Function ToArray() As T()
        Dim res() As T
        Dim i As Integer
        If cnt > 0 Then
            ReDim res(cnt - 1)
            For i = 0 To cnt - 1
                res(i) = buf(i)
            Next
        End If
        Return res
    End Function

    ' Grow makes room for n items by doubling the storage (8 at least).
    Private Sub Grow(n As Integer)
        Dim size As Integer = UBound(buf) + 1
        If n <= size Then Return
        size *= 2
        If size < 8 Then size = 8
        ReDim Preserve buf(size - 1)
    End Sub
End Class

' Map keeps its entries in insertion order in ks, vs, hs (hash) and live.
' heads (per bucket) and nxt (per entry) chain the entries of a bucket; both
' hold an entry index + 1, so 0 ends a chain. Remove only clears live; Rebuild
' drops the removed entries when the arrays are full.
Public Class Map(Of K, V)
    Private ks() As K
    Private vs() As V
    Private hs() As Integer
    Private nxt() As Integer
    Private live() As Boolean
    Private heads() As Integer
    Private used As Integer
    Private cnt As Integer

    Public Sub New()
        Clear()
    End Sub

    Public ReadOnly Property Count As Integer
        Get
            Return cnt
        End Get
    End Property

    Public Default Property Item(key As K) As V
        Get
            Dim i As Integer = Find(key, __Hash(key))
            If i < 0 Then __Raise(9)
            Return vs(i)
        End Get
        Set(value As V)
            Dim h As Integer = __Hash(key)
            Dim i As Integer = Find(key, h)
            If i >= 0 Then
                vs(i) = value
            Else
                Append(key, value, h)
            End If
        End Set
    End Property

    Public Function ContainsKey(key As K) As Boolean
        Return Find(key, __Hash(key)) >= 0
    End Function

    Public Function GetOrDefault(key As K, fallback As V) As V
        Dim i As Integer = Find(key, __Hash(key))
        If i < 0 Then Return fallback
        Return vs(i)
    End Function

    Public Function Remove(key As K) As Boolean
        Dim i As Integer = Find(key, __Hash(key))
        If i < 0 Then Return False
        live(i) = False
        cnt -= 1
        Return True
    End Function

    Public Sub Clear()
        ReDim ks(7)
        ReDim vs(7)
        ReDim hs(7)
        ReDim nxt(7)
        ReDim live(7)
        ReDim heads(7)
        used = 0
        cnt = 0
    End Sub

    Public Function Keys() As List(Of K)
        Dim res As New List(Of K)
        Dim i As Integer
        For i = 0 To used - 1
            If live(i) Then
                res.Add(ks(i))
            End If
        Next
        Return res
    End Function

    Public Function Values() As List(Of V)
        Dim res As New List(Of V)
        Dim i As Integer
        For i = 0 To used - 1
            If live(i) Then
                res.Add(vs(i))
            End If
        Next
        Return res
    End Function

    ' Find returns the entry index of key (hash h), or -1.
    Private Function Find(key As K, h As Integer) As Integer
        Dim i As Integer = heads(Slot(h)) - 1
        Do While i >= 0
            If live(i) AndAlso hs(i) = h AndAlso __Equals(ks(i), key) Then Return i
            i = nxt(i) - 1
        Loop
        Return -1
    End Function

    Private Function Slot(h As Integer) As Integer
        Dim b As Integer = h Mod (UBound(heads) + 1)
        If b < 0 Then b += UBound(heads) + 1
        Return b
    End Function

    Private Sub Append(key As K, value As V, h As Integer)
        Dim b As Integer
        If used > UBound(ks) Then Rebuild()
        b = Slot(h)
        ks(used) = key
        vs(used) = value
        hs(used) = h
        live(used) = True
        nxt(used) = heads(b)
        heads(b) = used + 1
        used += 1
        cnt += 1
    End Sub

    ' Rebuild moves the live entries to the front in their order, sizes the
    ' arrays to at least twice the live entries plus one, and relinks them.
    Private Sub Rebuild()
        Dim n As Integer
        Dim i As Integer
        Dim b As Integer
        Dim size As Integer = 8
        For i = 0 To used - 1
            If live(i) Then
                ks(n) = ks(i)
                vs(n) = vs(i)
                hs(n) = hs(i)
                n += 1
            End If
        Next
        Do While size < 2 * (n + 1)
            size *= 2
        Loop
        used = n
        ReDim Preserve ks(size - 1)
        ReDim Preserve vs(size - 1)
        ReDim Preserve hs(size - 1)
        ReDim nxt(size - 1)
        ReDim live(size - 1)
        ReDim heads(size - 1)
        For i = 0 To n - 1
            b = Slot(hs(i))
            live(i) = True
            nxt(i) = heads(b)
            heads(b) = i + 1
        Next
    End Sub
End Class

Public Class Set(Of T)
    Private items As New Map(Of T, Boolean)

    Public Sub New()
    End Sub

    Public ReadOnly Property Count As Integer
        Get
            Return items.Count
        End Get
    End Property

    Public Function Add(item As T) As Boolean
        If items.ContainsKey(item) Then Return False
        items(item) = True
        Return True
    End Function

    Public Function Contains(item As T) As Boolean
        Return items.ContainsKey(item)
    End Function

    Public Function Remove(item As T) As Boolean
        Return items.Remove(item)
    End Function

    Public Sub Clear()
        items.Clear()
    End Sub

    Public Function ToList() As List(Of T)
        Return items.Keys()
    End Function
End Class

' Queue is a ring buffer: the items are buf(head), buf(head + 1), ... modulo
' the buffer size.
Public Class Queue(Of T)
    Private buf() As T
    Private head As Integer
    Private cnt As Integer

    Public Sub New()
    End Sub

    Public ReadOnly Property Count As Integer
        Get
            Return cnt
        End Get
    End Property

    Public Sub Enqueue(item As T)
        If cnt > UBound(buf) Then Grow()
        buf((head + cnt) Mod (UBound(buf) + 1)) = item
        cnt += 1
    End Sub

    Public Function Dequeue() As T
        Dim v As T
        If cnt = 0 Then __Raise(5)
        v = buf(head)
        head = (head + 1) Mod (UBound(buf) + 1)
        cnt -= 1
        Return v
    End Function

    Public Function Peek() As T
        If cnt = 0 Then __Raise(5)
        Return buf(head)
    End Function

    Public Sub Clear()
        Erase buf
        head = 0
        cnt = 0
    End Sub

    ' Grow copies the items in order into a larger buffer that starts at 0.
    Private Sub Grow()
        Dim size As Integer = UBound(buf) + 1
        Dim fresh() As T
        Dim i As Integer
        ReDim fresh(2 * size + 7)
        For i = 0 To cnt - 1
            fresh(i) = buf((head + i) Mod size)
        Next
        buf = fresh
        head = 0
    End Sub
End Class

Public Class Stack(Of T)
    Private buf() As T
    Private cnt As Integer

    Public Sub New()
    End Sub

    Public ReadOnly Property Count As Integer
        Get
            Return cnt
        End Get
    End Property

    Public Sub Push(item As T)
        If cnt > UBound(buf) Then
            ReDim Preserve buf(2 * cnt + 7)
        End If
        buf(cnt) = item
        cnt += 1
    End Sub

    Public Function Pop() As T
        If cnt = 0 Then __Raise(5)
        cnt -= 1
        Return buf(cnt)
    End Function

    Public Function Peek() As T
        If cnt = 0 Then __Raise(5)
        Return buf(cnt - 1)
    End Function

    Public Sub Clear()
        Erase buf
        cnt = 0
    End Sub
End Class
