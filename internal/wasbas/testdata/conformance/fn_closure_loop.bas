' fn_closure_loop: a Dim in a loop body makes a new cell per pass; For and For Each variables keep one cell
Function Fetch(f As Function() As Integer) As Integer
    Return f()
End Function
Sub Fire(s As Sub())
    s()
End Sub
Sub Run()
    Dim fresh(2) As Function() As Integer
    Dim same(2) As Function() As Integer
    Dim i As Integer
    For i = 0 To 2
        Dim k As Integer = i * 10
        fresh(i) = Function() k
        same(i) = Function() i
    Next
    Print "fresh " & Fetch(fresh(0)) & " " & Fetch(fresh(1)) & " " & Fetch(fresh(2))
    Print "same " & Fetch(same(0)) & " " & Fetch(same(2))
    Dim walk(2) As Function() As Integer
    Dim n As Integer
    For Each w As Integer In {4, 5, 6}
        walk(n) = Function() w
        n += 1
    Next
    Print "walk " & Fetch(walk(0)) & " " & Fetch(walk(2))
    Dim bumpers(1) As Sub()
    Dim readers(1) As Function() As Integer
    Dim j As Integer
    Do While j < 2
        Dim c As Integer = j + 1
        bumpers(j) = Sub() c *= 7
        readers(j) = Function() c
        j += 1
    Loop
    Fire(bumpers(0))
    Fire(bumpers(0))
    Fire(bumpers(1))
    Print "cells " & Fetch(readers(0)) & " " & Fetch(readers(1))
End Sub
Run()
