' gen_list_basics: List(Of T) adds, inserts, removes, searches, converts and walks in insertion order
Dim nums As New List(Of Integer)
Print "empty " & nums.Count
Dim k As Integer
For k = 1 To 5
    nums.Add(k * 10)
Next
nums.Insert(0, 5)
nums.Insert(nums.Count, 99)
nums.Insert(3, 25)
Print "count " & nums.Count & " first " & nums(0) & " last " & nums(nums.Count - 1)
Print "items";
For Each v As Integer In nums
    Print " " & v;
Next
Print
nums(1) = 11
nums(2) += 1
nums.RemoveAt(4)
Print nums.Contains(40) & " " & nums.Contains(30) & " " & nums.IndexOf(25) & " " & nums.IndexOf(7)
Print nums.Remove(50) & " " & nums.Remove(50) & " " & nums.Count
Dim arr() As Integer = nums.ToArray()
Print "array " & LBound(arr) & ".." & UBound(arr) & ":";
For Each u As Integer In arr
    Print " " & u;
Next
Print
nums.Clear()
Print "cleared " & nums.Count & " " & nums.Contains(11)
Dim tags As New List(Of String)
tags.Add("b")
tags.Add("a")
tags.Add("b")
Print tags.IndexOf("b") & " " & tags.Remove("b") & " " & tags(0) & tags(1) & " " & tags.Count
