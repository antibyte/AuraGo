' Understand against scripted answers: a run call, a refused call, a suppressed call, an engine error and recovery.
Enum Way
    North
    South
End Enum
' Takes an item.
Tool Sub Take(item As String) When "take", "pick up"
    Print "take " & item
End Sub
' Looks at something.
Tool Sub Look(target As String)
    Print "look " & target
End Sub
' Talks to a person.
Tool Sub Talk(person As String, Optional topic As String = "weather")
    Print "talk " & person & " about " & topic
End Sub
' Goes somewhere.
' way: the direction
' steps [0 To 9]: how far
Tool Sub Go(way As Way, steps As Integer)
    Print "go " & CInt(way) & " " & steps
End Sub

Dim u As Understanding = Understand("take the lantern", Take, Look)
Print u.Calls.Count & " " & u.Rejected & " [" & u.Reason & "]"
Print u.Calls.Item(0).Name & ": " & u.Calls.Item(0).Arguments
Print "conf " & AiConfidence()

u = Understand("go far", Talk, Go)
Print u.Calls.Count & " " & u.Rejected & " [" & u.Reason & "]"
Print "conf " & AiConfidence()

u = Understand("take the lantern", Take, Look)
Print u.Calls.Count & " " & u.Rejected & " [" & u.Reason & "]"

Try
    u = Understand("talk to anna", Talk, Go)
    Print "no error"
Catch e As RuntimeError
    Print "caught " & e.Number & " " & AiReason() & " " & AiConfidence()
End Try

u = Understand("talk to anna", Talk, Go)
Print u.Calls.Count & " " & u.Rejected & " [" & u.Reason & "]"
Print u.Calls.Item(0).Arguments
u = Understand("south two steps", Talk, Go)
Print u.Calls.Item(0).Name & ": " & u.Calls.Item(0).Arguments
u = Understand("nothing at all", Take, Look)
Print u.Calls.Count & " " & u.Rejected & " [" & u.Reason & "]"
