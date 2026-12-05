' type_array_field: a fixed array field is part of the value and is copied element by element
Type Board
    cells(1 To 3) As Integer
    owner As String
End Type
Dim a As Board
Dim b As Board
Dim i As Integer
For i = 1 To 3
    a.cells(i) = i * 11
Next
a.owner = "ann"
b = a
b.cells(2) = 0
Print a.cells(1); a.cells(2); a.cells(3); " "; a.owner
Print b.cells(1); b.cells(2); b.cells(3); " "; b.owner
Print LBound(a.cells); UBound(a.cells)
