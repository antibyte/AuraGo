' gen_queue_bfs: breadth-first search over a text maze with Queue, Map and Stack
Const COLS = 8
Dim maze() As String = {"S..#....", ".#.#.##.", ".#...#..", "...#.#E#"}
Function CellAt(r As Integer, c As Integer) As String
    If r < 0 OrElse r > UBound(maze) OrElse c < 0 OrElse c >= COLS Then Return "#"
    Return Mid(maze(r), c + 1, 1)
End Function
Dim dr() As Integer = {0, 1, 0, -1}
Dim dc() As Integer = {1, 0, -1, 0}
Dim moveName() As String = {"R", "D", "L", "U"}
Dim dist As New Map(Of Integer, Integer)
Dim parent As New Map(Of Integer, Integer)
Dim todo As New Queue(Of Integer)
Dim goal As Integer = -1
Dim far As Integer
Dim cur As Integer
Dim d As Integer
Dim nb As Integer
dist(0) = 0
todo.Enqueue(0)
Do While todo.Count > 0
    cur = todo.Dequeue()
    If CellAt(cur \ COLS, cur Mod COLS) = "E" Then goal = cur
    For d = 0 To 3
        nb = cur + dr(d) * COLS + dc(d)
        If CellAt(cur \ COLS + dr(d), cur Mod COLS + dc(d)) <> "#" AndAlso Not dist.ContainsKey(nb) Then
            dist(nb) = dist(cur) + 1
            parent(nb) = cur
            todo.Enqueue(nb)
            If dist(nb) > far Then far = dist(nb)
        End If
    Next
Loop
Print "reached " & dist.Count & " cells, goal at " & dist(goal) & ", farthest " & far
Dim back As New Stack(Of Integer)
Dim walk As Integer = goal
Do While walk <> 0
    back.Push(walk)
    walk = parent(walk)
Loop
Dim path As String
Dim prev As Integer
Dim stepTo As Integer
Do While back.Count > 0
    stepTo = back.Pop()
    For d = 0 To 3
        If stepTo - prev = dr(d) * COLS + dc(d) Then path &= moveName(d)
    Next
    prev = stepTo
Loop
Print "path " & path & " (" & Len(path) & " steps)"
Print "stack empty " & back.Count & ", queue empty " & todo.Count
Print "wall " & dist.ContainsKey(3) & ", nook " & dist.GetOrDefault(28, -1)
todo.Enqueue(5)
todo.Enqueue(6)
Print "peek " & todo.Peek() & " of " & todo.Count
