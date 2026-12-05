Dim i As Integer
If i > 0 Print 1 ' expect: WB1010 @2:10
* 2 ' expect: WB1011 @3:1
Print 1 2 ' expect: WB1012 @4:9
Next ' expect: WB1014 @5:1
Case 1 ' expect: WB1028 @6:1
Exit For ' expect: WB1020 @7:1
Continue Do ' expect: WB1021 @8:1
Return ' expect: WB1024 @9:1
If i > 0 Then For ' expect: WB1027 @10:15
For i = 1 To 2
Next j ' expect: WB1015 @12:6
Do While i < 3
    i += 1
Loop Until i > 5 ' expect: WB1016 @15:6
