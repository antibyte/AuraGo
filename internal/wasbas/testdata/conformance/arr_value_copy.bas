' Dynamic array fields share on direct assignment and clone inside a record value.
Type Bucket
    values() As Integer
End Type
Sub Fill(ByVal a() As Integer)
    a(0) = 77
    ReDim Preserve a(5)
End Sub
Sub SetFirst(ByRef a() As Integer)
    a(0) = 99
End Sub
Dim src = {1, 2}
Dim a As Bucket
a.values = src
Dim b As Bucket = a
Fill src
Print src(0); UBound(src)
SetFirst src
Print a.values(0); b.values(0)
ReDim Preserve b.values(3)
Print b.values(1); UBound(b.values); UBound(a.values)
Dim records(1 To 2) As Bucket
records(1) = b
Dim copy = CopyArray(records)
copy(1).values(0) = 9
Print LBound(copy); UBound(copy); records(1).values(0); copy(1).values(0)
Erase b.values
Print UBound(b.values); UBound(a.values)
