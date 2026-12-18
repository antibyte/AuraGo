' ai_calls_none: Understand in a program without Tool Subs, WB2613
Dim u As Understanding
u = Understand("take the lamp")  ' expect: WB2613 @3:5
Dim j As Job(Of Understanding) = StartUnderstand("take the lamp")  ' expect: WB2613 @4:34
