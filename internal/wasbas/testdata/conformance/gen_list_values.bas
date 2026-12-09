' gen_list_values: Contains, IndexOf and Remove compare TYPEs field by field, objects and functions by identity
Type Spot
    X As Integer
    Y As Integer
End Type
Type Note
    Text As String
    At As Spot
    Marks(1 To 2) As Integer
    Weight As Double
End Type
Class Gadget
    Public Id As Integer
    Sub New(i As Integer)
        Id = i
    End Sub
End Class
Function MakeNote(t As String, x As Integer, m As Integer) As Note
    Dim nt As Note
    nt.Text = t
    nt.At.X = x
    nt.At.Y = -x
    nt.Marks(2) = m
    nt.Weight = 0.5
    Return nt
End Function
Dim notes As New List(Of Note)
notes.Add(MakeNote("a", 1, 7))
notes.Add(MakeNote("b", 2, 8))
notes.Add(MakeNote("a", 1, 9))
Print notes.IndexOf(MakeNote("a", 1, 9)) & " " & notes.IndexOf(MakeNote("a", 1, 7)) & " " & notes.Contains(MakeNote("b", 2, 7))
Dim probe As Note = MakeNote("b", 2, 8)
probe.Weight = 0.25
Print notes.Contains(probe) & " " & notes.Remove(MakeNote("b", 2, 8)) & " " & notes.Count
Dim spots As New List(Of Spot)
Dim sp As Spot
sp.X = 3
spots.Add(sp)
sp.Y = 4
spots.Add(sp)
Print spots.IndexOf(sp) & " " & spots(0).Y & " " & spots.Contains(sp)
Dim gs As New List(Of Gadget)
Dim g1 As New Gadget(1)
gs.Add(g1)
gs.Add(New Gadget(1))
Print gs.IndexOf(g1) & " " & gs.Contains(New Gadget(1)) & " " & gs.IndexOf(gs(1))
Dim fns As New List(Of Function(Integer) As Integer)
Dim twice As Function(Integer) As Integer = Function(n) n * 2
fns.Add(twice)
fns.Add(Function(n) n * 2)
Dim other As Function(Integer) As Integer = fns(1)
Print fns.IndexOf(twice) & " " & fns.Contains(Function(n) n * 2) & " " & other(5)
